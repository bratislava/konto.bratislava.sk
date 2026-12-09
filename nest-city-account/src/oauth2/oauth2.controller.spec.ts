import { LineLoggerService } from '@bratislava/log-nest'
import { createMock } from '@golevelup/ts-vitest'
import { HttpStatus } from '@nestjs/common'
import { GUARDS_METADATA } from '@nestjs/common/constants'
import { Test, TestingModule } from '@nestjs/testing'
import { Response } from 'express'

import { CognitoGuard } from '../auth/guards/cognito.guard'
import { HttpsGuard } from '../utils/guards/https.guard'
import { AuthorizationRequestDto, TokenRequestDto } from './dtos/requests.oauth2.dto'
import { OAuth2ExceptionFilter } from './filters/oauth2-exception.filter'
import {
  AuthRequestIdGuard,
  RequestWithValidatedAuthorizationData,
} from './guards/auth-request-id.guard'
import { AuthorizationRequestGuard } from './guards/authorization-request.guard'
import { RequestWithClientCredentials, TokenRequestGuard } from './guards/token-request.guard'
import { OAuth2Controller } from './oauth2.controller'
import { OAuth2Service } from './oauth2.service'
import { TokenRequestValidationPipe } from './pipes/token-request-validation.pipe'

describe('OAuth2Controller', () => {
  let controller: OAuth2Controller
  let oauth2Service: OAuth2Service

  const validAuthRequestData: AuthorizationRequestDto = {
    response_type: 'code',
    client_id: 'test-client-id',
    redirect_uri: 'https://example.com/callback',
    scope: 'read',
    state: 'csrf-123',
    code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    code_challenge_method: 'S256',
  }

  function mockResponse(): Response {
    return createMock<Response>({ redirect: vi.fn() })
  }

  function mockReqWithAuthData(
    overrides: { body?: Record<string, unknown>; query?: Record<string, string> } = {}
  ): RequestWithValidatedAuthorizationData {
    return createMock<RequestWithValidatedAuthorizationData>({
      body: overrides.body ?? {},
      query: overrides.query ?? {},
      authorizationRequestData: validAuthRequestData,
    })
  }

  function mockReqWithCreds(
    overrides: {
      body?: Partial<TokenRequestDto>
      tokenClientId?: string
      oauth2ClientSecret?: string
    } = {}
  ): RequestWithClientCredentials {
    return createMock<RequestWithClientCredentials>({
      body: overrides.body ?? {},
      tokenClientId: overrides.tokenClientId,
      oauth2ClientSecret: overrides.oauth2ClientSecret,
    })
  }

  function guardsOf(method: keyof OAuth2Controller): unknown {
    const handler = Object.getOwnPropertyDescriptor(OAuth2Controller.prototype, method)
      ?.value as object
    return Reflect.getMetadata(GUARDS_METADATA, handler) as unknown
  }

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [OAuth2Controller],
      providers: [
        LineLoggerService,
        { provide: OAuth2Service, useValue: createMock<OAuth2Service>() },
      ],
    })
      .overrideGuard(HttpsGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(AuthorizationRequestGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(AuthRequestIdGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(CognitoGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(TokenRequestGuard)
      .useValue({ canActivate: () => true })
      .overrideFilter(OAuth2ExceptionFilter)
      .useValue({ catch: vi.fn() })
      .overridePipe(TokenRequestValidationPipe)
      .useValue({ transform: (v: unknown) => v })
      .compile()

    controller = module.get<OAuth2Controller>(OAuth2Controller)
    oauth2Service = module.get<OAuth2Service>(OAuth2Service)
  })

  it('should be defined', () => {
    expect(controller).toBeDefined()
  })

  /**
   * GET /oauth2/authorize - Authorization Endpoint
   *
   * RFC 6749 Section 4.1.1 - Authorization Request
   * RFC 9700 - Use 303 See Other for OAuth2 redirects
   * CUSTOM PROXY DETAIL: Redirects to frontend login page, not a consent screen.
   * The endpoint conforms to the RFC contract; the redirect target is implementation-specific.
   */
  describe('authorize', () => {
    it('should store authorization request via service', async () => {
      vi.mocked(oauth2Service.storeAuthorizationRequest).mockResolvedValue('auth-req-id-123')
      vi.mocked(oauth2Service.buildLoginRedirectUrl).mockReturnValue('https://login.example.com')
      await controller.authorize(validAuthRequestData, mockResponse())
      expect(oauth2Service.storeAuthorizationRequest).toHaveBeenCalledWith(validAuthRequestData)
    })

    it('should build login redirect URL with query and authRequestId', async () => {
      vi.mocked(oauth2Service.storeAuthorizationRequest).mockResolvedValue('auth-req-id-123')
      vi.mocked(oauth2Service.buildLoginRedirectUrl).mockReturnValue('https://login.example.com')
      await controller.authorize(validAuthRequestData, mockResponse())
      expect(oauth2Service.buildLoginRedirectUrl).toHaveBeenCalledWith(
        validAuthRequestData,
        'auth-req-id-123'
      )
    })

    it('should redirect with 303 See Other per RFC 9700', async () => {
      vi.mocked(oauth2Service.storeAuthorizationRequest).mockResolvedValue('auth-req-id-123')
      const url = 'https://login.example.com?authRequestId=auth-req-id-123'
      vi.mocked(oauth2Service.buildLoginRedirectUrl).mockReturnValue(url)
      const res = mockResponse()
      await controller.authorize(validAuthRequestData, res)
      expect(res.redirect).toHaveBeenCalledWith(HttpStatus.SEE_OTHER, url)
    })

    it('should propagate service exceptions from storeAuthorizationRequest', async () => {
      const dbError = new Error('DB down')
      // CUSTOM PROXY DETAIL: Service errors (e.g., DB failure) propagate to the exception filter
      vi.mocked(oauth2Service.storeAuthorizationRequest).mockRejectedValue(dbError)
      await expect(controller.authorize(validAuthRequestData, mockResponse())).rejects.toBe(dbError)
    })
  })

  /**
   * POST /oauth2/store - Store Tokens Endpoint
   * CUSTOM PROXY DETAIL: Custom endpoint for the split authorization flow used by our
   * Cognito proxy. Not part of any RFC, but feeds into the RFC-conformant /token endpoint.
   */
  describe('storeTokens', () => {
    it('should require a logged-in user (CognitoGuard) before loading the authorization request', () => {
      expect(guardsOf('storeTokens')).toEqual([CognitoGuard, AuthRequestIdGuard])
    })

    it('should call service with authRequestId, client_id, refreshToken, and the logged-in user', async () => {
      const req = mockReqWithAuthData({
        body: { authRequestId: 'auth-req-id-123', refreshToken: 'refresh-abc' },
      })
      await controller.storeTokens(
        { authRequestId: 'auth-req-id-123', refreshToken: 'refresh-abc' },
        req,
        'user-sub'
      )
      expect(oauth2Service.storeTokensForAuthRequest).toHaveBeenCalledWith(
        'auth-req-id-123',
        'test-client-id',
        'refresh-abc',
        'user-sub'
      )
    })
  })

  /**
   * GET /oauth2/continue - Continue Authorization Endpoint
   *
   * RFC 6749 Section 4.1.2 - Authorization Response
   */
  describe('continueComplete', () => {
    it('should require a logged-in user (CognitoGuard) before loading the authorization request', () => {
      expect(guardsOf('continueComplete')).toEqual([CognitoGuard, AuthRequestIdGuard])
    })

    it('should generate the authorization code for the logged-in user and return the redirect URL', async () => {
      vi.mocked(oauth2Service.continueAuthorization).mockResolvedValue({
        code: 'code-xyz',
        state: 'csrf-123',
      })
      const redirectUrl = 'https://example.com/callback?code=code-xyz&state=csrf-123'
      vi.mocked(oauth2Service.buildAuthorizationResponseRedirectUrl).mockReturnValue(redirectUrl)
      const req = mockReqWithAuthData({ query: { authRequestId: 'auth-req-id-123' } })
      const result = await controller.continueComplete(
        { authRequestId: 'auth-req-id-123' },
        req,
        'user-sub'
      )
      expect(oauth2Service.continueAuthorization).toHaveBeenCalledWith(
        'auth-req-id-123',
        validAuthRequestData,
        'user-sub'
      )
      expect(oauth2Service.buildAuthorizationResponseRedirectUrl).toHaveBeenCalledWith(
        'https://example.com/callback',
        { code: 'code-xyz', state: 'csrf-123' }
      )
      expect(result).toEqual({ redirectUrl })
    })
  })

  /**
   * POST /oauth2/token - Token Endpoint
   *
   * RFC 6749 Section 5.1 - Successful token response
   * RFC 6749 Section 4.1.3 - authorization_code grant
   * RFC 6749 Section 6 - refresh_token grant
   */
  describe('token', () => {
    it('should normalize client credentials from guard into request body', async () => {
      // RFC 6749 Section 2.3.1: Client credentials extracted from HTTP Basic Auth by guard
      vi.mocked(oauth2Service.token).mockResolvedValue({
        access_token: 'at',
        token_type: 'Bearer',
        expires_in: 3600,
      })
      const body: TokenRequestDto = {
        grant_type: 'authorization_code',
        code: 'xyz',
        redirect_uri: 'https://example.com/callback',
        code_verifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
      }
      const req = mockReqWithCreds({
        body,
        tokenClientId: 'guard-client',
        oauth2ClientSecret: 'guard-secret',
      })
      await controller.token(body, req)
      expect(body.client_id).toBe('guard-client')
      expect(body.client_secret).toBe('guard-secret')
    })

    it('should not overwrite body credentials when guard credentials are incomplete (clientId without secret)', async () => {
      // Guard credentials are only applied when BOTH tokenClientId and
      // oauth2ClientSecret are present; a partial pair must leave the body as is
      vi.mocked(oauth2Service.token).mockResolvedValue({
        access_token: 'at',
        token_type: 'Bearer',
        expires_in: 3600,
      })
      const body: TokenRequestDto = {
        grant_type: 'authorization_code',
        code: 'xyz',
        redirect_uri: 'https://example.com/callback',
        code_verifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
        client_id: 'body-client',
      }
      const req = mockReqWithCreds({ body, tokenClientId: 'guard-client' }) // oauth2ClientSecret undefined
      await controller.token(body, req)
      expect(body.client_id).toBe('body-client') // not overwritten
    })

    it('should delegate to oauth2Service.token() and return the result', async () => {
      const tokenResponse = {
        access_token: 'at',
        token_type: 'Bearer' as const,
        expires_in: 3600,
        refresh_token: 'rt',
      }
      vi.mocked(oauth2Service.token).mockResolvedValue(tokenResponse)
      const body: TokenRequestDto = {
        grant_type: 'authorization_code',
        code: 'xyz',
        redirect_uri: 'https://example.com/callback',
        code_verifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
      }
      const result = await controller.token(body, mockReqWithCreds({ body }))
      expect(oauth2Service.token).toHaveBeenCalledWith(body)
      expect(result).toBe(tokenResponse)
    })
  })

  /**
   * GET /oauth2/info - Client Info Endpoint
   * CUSTOM PROXY DETAIL: Returns client public name and ID for frontend display
   * during the custom split-flow login UI. Not part of any RFC.
   */
  describe('info', () => {
    it('should return client info using client_id from authorizationRequestData', () => {
      const clientInfo = { clientId: 'test-client-id', clientName: 'Test App' }
      vi.mocked(oauth2Service.getClientInfo).mockReturnValue(clientInfo)
      const req = mockReqWithAuthData({ query: { authRequestId: 'auth-req-id-123' } })
      const result = controller.info({ authRequestId: 'auth-req-id-123' }, req)
      expect(oauth2Service.getClientInfo).toHaveBeenCalledWith('test-client-id')
      expect(result).toBe(clientInfo)
    })
  })
})
