import { LineLoggerService } from '@bratislava/log-nest'
import { createMock } from '@golevelup/ts-vitest'
import { Test, TestingModule } from '@nestjs/testing'
import type { Mock } from 'vitest'

import { oauth2DataFactory } from '../__tests__/factories/oauth2Data.factory'
import { expectAny, expectDefined, expectObjectContaining } from '../__tests__/matchers'
import BaConfigService from '../config/ba-config.service'
import { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import * as crypto from '../utils/crypto'
import { CognitoSubservice } from '../utils/subservices/cognito.subservice'
import * as tokenSerialization from '../utils/tokenSerialization'
import { TokenData } from '../utils/tokenSerialization'
import { TokenRequestDto } from './dtos/requests.oauth2.dto'
import { OAuth2AuthorizationErrorCode, OAuth2TokenErrorCode } from './oauth2.error.enum'
import { OAuth2Exception } from './oauth2.exception'
import { OAuth2Service } from './oauth2.service'
import { OAuth2ErrorThrower } from './oauth2-error.thrower'
import { OAuth2Client, OAuth2ClientSubservice } from './subservices/oauth2-client.subservice'
import { OAuth2ValidationSubservice } from './subservices/oauth2-validation.subservice'

// Mock crypto and tokenSerialization modules
vi.mock('../utils/crypto', () => ({
  encryptData: vi.fn((data: string) => `enc:${data}`),
  decryptData: vi.fn((data: string) => data.replace('enc:', '')),
  timingSafeStringEqual: vi.fn(),
}))

vi.mock('../utils/tokenSerialization', () => ({
  serializeTokenData: vi.fn((token: string, clientId: string) =>
    JSON.stringify({ token, clientId })
  ),
  deserializeTokenData: vi.fn((data: string) => JSON.parse(data) as TokenData),
}))

const USER_SUB = 'cognito-user-sub'
// Unsigned: the service only decodes the access token
const base64UrlJson = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
const unsignedJwt = (payload: object) =>
  `${base64UrlJson({ alg: 'none', typ: 'JWT' })}.${base64UrlJson(payload)}.`
const FRESH_ACCESS_TOKEN = unsignedJwt({ sub: USER_SUB })

describe('OAuth2Service', () => {
  let service: OAuth2Service
  let oAuth2ErrorThrower: OAuth2ErrorThrower
  let prisma: PrismaService
  let cognitoSubservice: CognitoSubservice
  let baConfigService: { cognito: { clientId?: string }; oauth2: { loginUrl: string } }
  let clientSubservice: OAuth2ClientSubservice

  beforeEach(async () => {
    // clearAllMocks only clears call data, not implementations — restore the module mocks'
    // default behaviour so a `mockImplementation` override in one test cannot leak into the next.
    ;(crypto.encryptData as Mock).mockImplementation((data: string) => `enc:${data}`)
    ;(crypto.decryptData as Mock).mockImplementation((data: string) => data.replace('enc:', ''))
    ;(crypto.timingSafeStringEqual as Mock).mockImplementation(
      (await vi.importActual<typeof import('../utils/crypto')>('../utils/crypto'))
        .timingSafeStringEqual
    )
    ;(tokenSerialization.serializeTokenData as Mock).mockImplementation(
      (token: string, clientId: string) => JSON.stringify({ token, clientId })
    )
    ;(tokenSerialization.deserializeTokenData as Mock).mockImplementation(
      (data: string) => JSON.parse(data) as TokenData
    )

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LineLoggerService,
        OAuth2Service,
        OAuth2ErrorThrower,
        { provide: PrismaService, useValue: createMock<PrismaService>() },
        { provide: CognitoSubservice, useValue: createMock<CognitoSubservice>() },
        {
          provide: BaConfigService,
          useValue: {
            cognito: { clientId: undefined },
            oauth2: { loginUrl: 'https://login.example.com' },
          },
        },
        { provide: OAuth2ValidationSubservice, useValue: createMock<OAuth2ValidationSubservice>() },
        { provide: OAuth2ClientSubservice, useValue: createMock<OAuth2ClientSubservice>() },
      ],
    }).compile()

    service = module.get<OAuth2Service>(OAuth2Service)
    oAuth2ErrorThrower = module.get<OAuth2ErrorThrower>(OAuth2ErrorThrower)
    prisma = module.get<PrismaService>(PrismaService)
    cognitoSubservice = module.get<CognitoSubservice>(CognitoSubservice)
    baConfigService = module.get<BaConfigService>(BaConfigService)
    clientSubservice = module.get<OAuth2ClientSubservice>(OAuth2ClientSubservice)

    vi.spyOn(oAuth2ErrorThrower, 'authorizationException')
    vi.spyOn(oAuth2ErrorThrower, 'tokenException')
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })

  // ─── storeAuthorizationRequest ──────────────────────────────────────────

  /**
   * CUSTOM PROXY DETAIL: Server-side storage of authorization request parameters.
   * Not part of any RFC — it's how our Cognito proxy bridges the split flow without
   * passing tamperable params through the user-agent. The motivation aligns with
   * RFC 9700 Section 4.1 (parameter integrity).
   */
  describe('storeAuthorizationRequest', () => {
    it('should store all parameters in database and return the ID', async () => {
      vi.mocked(prisma.oAuth2Data.create).mockResolvedValue(oauth2DataFactory({ id: 'stored-id' }))
      const result = await service.storeAuthorizationRequest({
        response_type: 'code',
        client_id: 'cid',
        redirect_uri: 'https://example.com/cb',
        scope: 'read',
        state: 'csrf',
        code_challenge: 'challenge',
        code_challenge_method: 'S256',
      })
      expect(result).toBe('stored-id')
      expect(prisma.oAuth2Data.create).toHaveBeenCalledWith({
        data: {
          responseType: 'code',
          clientId: 'cid',
          redirectUri: 'https://example.com/cb',
          scope: 'read',
          state: 'csrf',
          codeChallenge: 'challenge',
          codeChallengeMethod: 'S256',
        },
      })
    })

    it('should convert optional scope/state to null when absent', async () => {
      // CUSTOM PROXY DETAIL: Prisma stores null for absent optional fields
      vi.mocked(prisma.oAuth2Data.create).mockResolvedValue(oauth2DataFactory({ id: 'stored-id' }))
      await service.storeAuthorizationRequest({
        response_type: 'code',
        client_id: 'cid',
        redirect_uri: 'https://example.com/cb',
        code_challenge: 'challenge',
        code_challenge_method: 'S256',
      })
      expect(prisma.oAuth2Data.create).toHaveBeenCalledWith({
        data: expectObjectContaining<Prisma.OAuth2DataCreateInput>({
          scope: null,
          state: null,
        }),
      })
    })

    it('should propagate database errors from prisma.create', async () => {
      const dbError = new Error('DB connection failed')
      vi.mocked(prisma.oAuth2Data.create).mockRejectedValue(dbError)
      await expect(
        service.storeAuthorizationRequest({
          response_type: 'code',
          client_id: 'cid',
          redirect_uri: 'https://example.com/cb',
          code_challenge: 'challenge',
          code_challenge_method: 'S256',
        })
      ).rejects.toBe(dbError)
    })
  })

  // ─── loadAuthorizationRequest ───────────────────────────────────────────

  describe('loadAuthorizationRequest', () => {
    it('should return undefined when the authorization request does not exist', async () => {
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(null)
      await expect(service.loadAuthorizationRequest('missing-id')).resolves.toBeUndefined()
    })

    it('should map a stored authorization request back to the request DTO', async () => {
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(
        oauth2DataFactory({
          responseType: 'code',
          clientId: 'cid',
          redirectUri: 'https://example.com/cb',
          scope: 'read',
          state: 'csrf',
          codeChallenge: 'challenge',
          codeChallengeMethod: 'S256',
        })
      )
      await expect(service.loadAuthorizationRequest('auth-req-id')).resolves.toEqual({
        response_type: 'code',
        client_id: 'cid',
        redirect_uri: 'https://example.com/cb',
        scope: 'read',
        state: 'csrf',
        code_challenge: 'challenge',
        code_challenge_method: 'S256',
      })
    })
  })

  // ─── storeTokensForAuthRequest ──────────────────────────────────────────

  /**
   * CUSTOM PROXY DETAIL: Called by POST /continue. We never receive an access
   * token directly - only the refresh token. We refresh it through Cognito to
   * obtain a fresh access token, then serialize (binding each token to the
   * client id) and encrypt all tokens before persisting them on the
   * authorization request row, since tokens must not be stored raw.
   */
  describe('storeTokensForAuthRequest', () => {
    beforeEach(() => {
      baConfigService.cognito.clientId = 'cognito-client-id'
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(
        oauth2DataFactory({ id: 'auth-req-id' })
      )
      vi.mocked(prisma.oAuth2Data.updateMany).mockResolvedValue({ count: 1 })
    })

    it('should refresh via Cognito, then serialize+encrypt all tokens bound to the client id and persist them', async () => {
      vi.mocked(cognitoSubservice.refreshTokens).mockResolvedValue({
        accessToken: FRESH_ACCESS_TOKEN,
        idToken: 'fresh-id',
      })

      await service.storeTokensForAuthRequest('auth-req-id', 'cid', 'refresh-tok', USER_SUB)

      // The (only) refresh token is exchanged at Cognito for a fresh access token
      expect(cognitoSubservice.refreshTokens).toHaveBeenCalledWith(
        'refresh-tok',
        'cognito-client-id'
      )

      // Each token is serialized with the client id (sender-constraining) before encryption
      expect(tokenSerialization.serializeTokenData).toHaveBeenCalledWith(FRESH_ACCESS_TOKEN, 'cid')
      expect(tokenSerialization.serializeTokenData).toHaveBeenCalledWith('fresh-id', 'cid')
      expect(tokenSerialization.serializeTokenData).toHaveBeenCalledWith('refresh-tok', 'cid')

      expect(prisma.oAuth2Data.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'auth-req-id',
          authorizationCode: null,
          OR: [{ userSub: null }, { userSub: USER_SUB }],
        },
        data: expectObjectContaining<Prisma.OAuth2DataUpdateManyMutationInput>({
          accessTokenEnc: `enc:${JSON.stringify({ token: FRESH_ACCESS_TOKEN, clientId: 'cid' })}`,
          idTokenEnc: `enc:${JSON.stringify({ token: 'fresh-id', clientId: 'cid' })}`,
          refreshTokenEnc: `enc:${JSON.stringify({ token: 'refresh-tok', clientId: 'cid' })}`,
          accessTokenExpiresAt: expectAny<Date>(Date),
          userSub: USER_SUB,
        }),
      })
    })

    it('should throw ACCESS_DENIED when the request already belongs to another user or has a code', async () => {
      vi.mocked(cognitoSubservice.refreshTokens).mockResolvedValue({
        accessToken: FRESH_ACCESS_TOKEN,
        idToken: undefined,
      })
      vi.mocked(prisma.oAuth2Data.updateMany).mockResolvedValue({ count: 0 })

      await expect(
        service.storeTokensForAuthRequest('auth-req-id', 'cid', 'refresh-tok', USER_SUB)
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.authorizationException).toHaveBeenCalledWith(
        OAuth2AuthorizationErrorCode.ACCESS_DENIED,
        'Authorization request belongs to a different user or is already completed',
        undefined,
        'Token store refused: request owned by another user or code already issued',
        { authRequestId: 'auth-req-id' }
      )
    })

    it('should throw ACCESS_DENIED and store nothing when the tokens belong to another user', async () => {
      vi.mocked(cognitoSubservice.refreshTokens).mockResolvedValue({
        accessToken: unsignedJwt({ sub: 'someone-else' }),
        idToken: undefined,
      })

      await expect(
        service.storeTokensForAuthRequest('auth-req-id', 'cid', 'refresh-tok', USER_SUB)
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.authorizationException).toHaveBeenCalledWith(
        OAuth2AuthorizationErrorCode.ACCESS_DENIED,
        'Tokens do not belong to the logged-in user',
        undefined,
        'Refresh token subject does not match the authenticated user',
        { authRequestId: 'auth-req-id' }
      )
      expect(prisma.oAuth2Data.updateMany).not.toHaveBeenCalled()
    })

    it('should store idTokenEnc as null when Cognito returns no id token', async () => {
      vi.mocked(cognitoSubservice.refreshTokens).mockResolvedValue({
        accessToken: FRESH_ACCESS_TOKEN,
        idToken: undefined,
      })

      await service.storeTokensForAuthRequest('auth-req-id', 'cid', 'refresh-tok', USER_SUB)

      expect(tokenSerialization.serializeTokenData).not.toHaveBeenCalledWith(undefined, 'cid')
      expect(prisma.oAuth2Data.updateMany).toHaveBeenCalledWith({
        where: expectAny<object>(Object),
        data: expectObjectContaining<Prisma.OAuth2DataUpdateManyMutationInput>({
          idTokenEnc: null,
        }),
      })
    })

    it('should default access token expiry to one hour when the JWT has no exp claim', async () => {
      // FRESH_ACCESS_TOKEN has no exp claim, so extractJwtExpiration returns undefined and we fall back
      vi.mocked(cognitoSubservice.refreshTokens).mockResolvedValue({
        accessToken: FRESH_ACCESS_TOKEN,
        idToken: undefined,
      })
      const updateSpy = vi.mocked(prisma.oAuth2Data.updateMany).mockResolvedValue({ count: 1 })

      const before = Date.now()
      await service.storeTokensForAuthRequest('auth-req-id', 'cid', 'refresh-tok', USER_SUB)

      const [updateArgs] = expectDefined(updateSpy.mock.lastCall)
      const storedExpiry = updateArgs.data.accessTokenExpiresAt as Date | undefined
      expect(storedExpiry?.getTime()).toBeGreaterThanOrEqual(before + 60 * 60 * 1000)
      expect(storedExpiry?.getTime()).toBeLessThanOrEqual(Date.now() + 60 * 60 * 1000)
    })

    it('should throw SERVER_ERROR when the authorization request does not exist', async () => {
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(null)

      await expect(
        service.storeTokensForAuthRequest('missing-id', 'cid', 'refresh-tok', USER_SUB)
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.authorizationException).toHaveBeenCalledWith(
        OAuth2AuthorizationErrorCode.SERVER_ERROR,
        'Authorization server error: unknown authorization request',
        undefined,
        'Unknown authorization request ID',
        { authRequestId: 'missing-id' }
      )
      expect(cognitoSubservice.refreshTokens).not.toHaveBeenCalled()
      expect(prisma.oAuth2Data.updateMany).not.toHaveBeenCalled()
    })

    it('should throw SERVER_ERROR when the Cognito refresh call fails', async () => {
      vi.mocked(cognitoSubservice.refreshTokens).mockRejectedValue(new Error('Cognito down'))

      await expect(
        service.storeTokensForAuthRequest('auth-req-id', 'cid', 'refresh-tok', USER_SUB)
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.authorizationException).toHaveBeenCalledWith(
        OAuth2AuthorizationErrorCode.SERVER_ERROR,
        'Authorization server error: failed to process tokens',
        undefined,
        'Failed to refresh tokens via Cognito',
        { error: expectAny<Error>(Error), authRequestId: 'auth-req-id' }
      )
      expect(prisma.oAuth2Data.updateMany).not.toHaveBeenCalled()
    })

    it('should throw SERVER_ERROR when Cognito returns no access token', async () => {
      vi.mocked(cognitoSubservice.refreshTokens).mockResolvedValue({
        accessToken: undefined,
        idToken: undefined,
      })

      await expect(
        service.storeTokensForAuthRequest('auth-req-id', 'cid', 'refresh-tok', USER_SUB)
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.authorizationException).toHaveBeenCalledWith(
        OAuth2AuthorizationErrorCode.SERVER_ERROR,
        'Authorization server error: failed to process tokens',
        undefined,
        'No access token returned from Cognito refresh',
        { authRequestId: 'auth-req-id', hasRefreshToken: true }
      )
      expect(prisma.oAuth2Data.updateMany).not.toHaveBeenCalled()
    })

    it('should throw SERVER_ERROR when token encryption fails', async () => {
      vi.mocked(cognitoSubservice.refreshTokens).mockResolvedValue({
        accessToken: FRESH_ACCESS_TOKEN,
        idToken: undefined,
      })
      ;(crypto.encryptData as Mock).mockImplementation(() => {
        throw new Error('CRYPTO_SECRET_KEY missing')
      })

      await expect(
        service.storeTokensForAuthRequest('auth-req-id', 'cid', 'refresh-tok', USER_SUB)
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.authorizationException).toHaveBeenCalledWith(
        OAuth2AuthorizationErrorCode.SERVER_ERROR,
        'Authorization server error: failed to process tokens',
        undefined,
        'Failed to encrypt tokens',
        { error: expectAny<Error>(Error), authRequestId: 'auth-req-id' }
      )
      expect(prisma.oAuth2Data.updateMany).not.toHaveBeenCalled()
    })
  })

  // ─── buildLoginRedirectUrl ──────────────────────────────────────────────

  describe('buildLoginRedirectUrl', () => {
    it('should build URL with authRequestId and isOAuth flag', () => {
      baConfigService.oauth2.loginUrl = 'https://login.example.com'
      const url = service.buildLoginRedirectUrl(
        {
          response_type: 'code',
          client_id: 'cid',
          redirect_uri: 'https://example.com/cb',
          code_challenge: 'challenge',
          code_challenge_method: 'S256',
        },
        'auth-req-123'
      )
      expect(url).toContain('authRequestId=auth-req-123')
      expect(url).toContain('isOAuth=true')
    })

    it('should include isIdentityVerificationRequired when scope includes identity:verified', () => {
      baConfigService.oauth2.loginUrl = 'https://login.example.com'
      const url = service.buildLoginRedirectUrl(
        {
          response_type: 'code',
          client_id: 'cid',
          redirect_uri: 'https://example.com/cb',
          scope: 'identity:verified',
          code_challenge: 'challenge',
          code_challenge_method: 'S256',
        },
        'auth-req-123'
      )
      expect(url).toContain('isIdentityVerificationRequired=true')
    })

    it('should NOT include isIdentityVerificationRequired when scope does not include identity:verified', () => {
      // CUSTOM PROXY DETAIL: Only set verification flag for the custom identity:verified scope
      baConfigService.oauth2.loginUrl = 'https://login.example.com'
      const url = service.buildLoginRedirectUrl(
        {
          response_type: 'code',
          client_id: 'cid',
          redirect_uri: 'https://example.com/cb',
          scope: 'read',
          code_challenge: 'challenge',
          code_challenge_method: 'S256',
        },
        'auth-req-123'
      )
      expect(url).not.toContain('isIdentityVerificationRequired')
    })
  })

  // ─── continueAuthorization ──────────────────────────────────────────────

  /**
   * RFC 6749 Section 4.1.2 - Authorization Response
   *
   *   "The authorization code MUST expire shortly after it is issued to mitigate
   *    the risk of leaks. A maximum authorization code lifetime of 10 minutes is
   *    RECOMMENDED. The client MUST NOT use the authorization code more than once."
   */
  describe('continueAuthorization', () => {
    const authRequest = {
      response_type: 'code',
      client_id: 'cid',
      redirect_uri: 'https://example.com/cb',
      code_challenge: 'challenge',
      code_challenge_method: 'S256',
    }
    const tokensStoredRow = oauth2DataFactory({
      id: 'auth-req-id',
      userSub: USER_SUB,
      accessTokenEnc: 'enc:access',
      refreshTokenEnc: 'enc:refresh',
      accessTokenExpiresAt: new Date(Date.now() + 3600000),
    })

    beforeEach(() => {
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(tokensStoredRow)
      vi.mocked(prisma.oAuth2Data.updateMany).mockResolvedValue({ count: 1 })
    })

    it('should generate a random authorization code and store it', async () => {
      const result = await service.continueAuthorization(
        'auth-req-id',
        {
          response_type: 'code',
          client_id: 'cid',
          redirect_uri: 'https://example.com/cb',
          state: 'csrf',
          code_challenge: 'challenge',
          code_challenge_method: 'S256',
        },
        USER_SUB
      )
      expect(result.code).toBeDefined()
      expect(result.code.length).toBeGreaterThan(0)
      expect(result.state).toBe('csrf')
      expect(prisma.oAuth2Data.updateMany).toHaveBeenCalledWith({
        where: { id: 'auth-req-id', userSub: USER_SUB },
        data: { authorizationCode: result.code, authorizationCodeCreatedAt: expectAny<Date>(Date) },
      })
    })

    it('should omit state from response when not present in request', async () => {
      const result = await service.continueAuthorization(
        'auth-req-id',
        {
          response_type: 'code',
          client_id: 'cid',
          redirect_uri: 'https://example.com/cb',
          code_challenge: 'challenge',
          code_challenge_method: 'S256',
        },
        USER_SUB
      )
      expect(result.state).toBeUndefined()
    })

    it('should omit state from response when state is empty string', async () => {
      // RFC 6749 Section 4.1.2: state REQUIRED if present in authorization request — empty string is falsy
      const result = await service.continueAuthorization(
        'auth-req-id',
        {
          response_type: 'code',
          client_id: 'cid',
          redirect_uri: 'https://example.com/cb',
          state: '',
          code_challenge: 'challenge',
          code_challenge_method: 'S256',
        },
        USER_SUB
      )
      expect(result.state).toBeUndefined()
    })

    it('should throw ACCESS_DENIED and issue no code when the caller is not the user whose tokens were stored', async () => {
      await expect(
        service.continueAuthorization('auth-req-id', authRequest, 'attacker-sub')
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.authorizationException).toHaveBeenCalledWith(
        OAuth2AuthorizationErrorCode.ACCESS_DENIED,
        'Authorization request belongs to a different user',
        undefined,
        'Authenticated user does not match the user whose tokens were stored',
        { authRequestId: 'auth-req-id' }
      )
      expect(prisma.oAuth2Data.updateMany).not.toHaveBeenCalled()
    })

    it.each([
      ['no row exists', null],
      ['/store never succeeded (no user, no tokens)', oauth2DataFactory({ id: 'auth-req-id' })],
      ['tokens are incomplete', { ...tokensStoredRow, accessTokenExpiresAt: null }],
    ])('should throw SERVER_ERROR and issue no code when %s', async (_, row) => {
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(row)
      await expect(
        service.continueAuthorization('auth-req-id', authRequest, USER_SUB)
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.authorizationException).toHaveBeenCalledWith(
        OAuth2AuthorizationErrorCode.SERVER_ERROR,
        'Authorization server error: unable to provide tokens for this authorization request',
        undefined,
        'Tokens not stored for authorization request',
        { authRequestId: 'auth-req-id' }
      )
      expect(prisma.oAuth2Data.updateMany).not.toHaveBeenCalled()
    })

    it('should throw ACCESS_DENIED when the owner changed between the check and the code write', async () => {
      vi.mocked(prisma.oAuth2Data.updateMany).mockResolvedValue({ count: 0 })
      await expect(
        service.continueAuthorization('auth-req-id', authRequest, USER_SUB)
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.authorizationException).toHaveBeenCalledWith(
        OAuth2AuthorizationErrorCode.ACCESS_DENIED,
        'Authorization request belongs to a different user',
        undefined,
        'Authenticated user does not match the user whose tokens were stored',
        { authRequestId: 'auth-req-id' }
      )
    })
  })

  // ─── buildAuthorizationResponseRedirectUrl ──────────────────────────────

  /**
   * RFC 6749 Section 4.1.2 - Authorization Response
   *   "code REQUIRED. state REQUIRED if present in authorization request."
   */
  describe('buildAuthorizationResponseRedirectUrl', () => {
    it('should build redirect URL with code parameter', () => {
      const url = service.buildAuthorizationResponseRedirectUrl('https://example.com/callback', {
        code: 'auth-code-xyz',
      })
      expect(url).toContain('code=auth-code-xyz')
    })

    it('should include state parameter when present in response', () => {
      const url = service.buildAuthorizationResponseRedirectUrl('https://example.com/callback', {
        code: 'auth-code-xyz',
        state: 'csrf-123',
      })
      expect(url).toContain('state=csrf-123')
    })

    it('should omit state parameter when not present', () => {
      const url = service.buildAuthorizationResponseRedirectUrl('https://example.com/callback', {
        code: 'auth-code-xyz',
      })
      expect(url).not.toContain('state=')
    })
  })

  // ─── exchangeCode (via token()) ─────────────────────────────────────────

  /**
   * RFC 6749 Section 4.1.2 - Authorization Code Properties
   *   "The authorization code MUST expire shortly after it is issued"
   *   "The client MUST NOT use the authorization code more than once"
   *
   * RFC 6749 Section 4.1.3 - Access Token Request
   *   "ensure that the 'redirect_uri' parameter is present if included in
   *    the initial authorization request, and if included ensure that
   *    their values are identical."
   *
   * RFC 7636 Section 4.6 - Server Verifies code_verifier
   */
  describe('token - authorization_code exchange', () => {
    const validOAuth2Data = oauth2DataFactory({
      id: 'auth-req-id',
      clientId: 'test-client',
      redirectUri: 'https://example.com/callback',
      authorizationCode: 'valid-code',
      authorizationCodeCreatedAt: new Date(),
      // PKCE is mandatory, so every stored request carries a challenge. 'plain' keeps the
      // verifier these tests send ('v') matching without hashing noise.
      codeChallenge: 'v',
      codeChallengeMethod: 'plain',
      accessTokenEnc: 'enc:access',
      refreshTokenEnc: 'enc:refresh',
      accessTokenExpiresAt: new Date(Date.now() + 3600000),
      scope: 'read',
    })

    beforeEach(() => {
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(validOAuth2Data)
      vi.mocked(prisma.oAuth2Data.delete).mockResolvedValue(oauth2DataFactory())
    })

    it('should return token response for a valid authorization code', async () => {
      const result = await service.token({
        grant_type: 'authorization_code',
        code: 'valid-code',
        redirect_uri: 'https://example.com/callback',
        code_verifier: 'v',
      })
      expect(result.access_token).toBe('enc:access')
      expect(result.token_type).toBe('Bearer')
      expect(result.refresh_token).toBe('enc:refresh')
      expect(result.expires_in).toBeGreaterThanOrEqual(0)
    })

    it('should throw INVALID_GRANT when authorization code is not found (RFC 6749 Section 4.1.2)', async () => {
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(null)
      await expect(
        service.token({
          grant_type: 'authorization_code',
          code: 'nonexistent',
          redirect_uri: 'https://example.com/callback',
          code_verifier: 'v',
        })
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.tokenException).toHaveBeenCalledWith(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: authorization code not found',
        undefined,
        'Authorization code not found',
        { hasCode: true }
      )
    })

    it('should delete code immediately after finding it — single-use enforcement (RFC 6749 Section 4.1.2)', async () => {
      await service.token({
        grant_type: 'authorization_code',
        code: 'valid-code',
        redirect_uri: 'https://example.com/callback',
        code_verifier: 'v',
      })
      expect(prisma.oAuth2Data.delete).toHaveBeenCalledWith({ where: { id: 'auth-req-id' } })
    })

    it('should throw INVALID_GRANT when code was already used (delete fails — race condition)', async () => {
      vi.mocked(prisma.oAuth2Data.delete).mockRejectedValue(new Error('Record not found'))
      await expect(
        service.token({
          grant_type: 'authorization_code',
          code: 'valid-code',
          redirect_uri: 'https://example.com/callback',
          code_verifier: 'v',
        })
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.tokenException).toHaveBeenCalledWith(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: authorization code already used or deleted',
        undefined,
        'Authorization code already used or deleted',
        { error: expectAny<Error>(Error), authRequestId: 'auth-req-id', clientId: 'test-client' }
      )
    })

    it('should throw INVALID_GRANT when authorization code has expired — 5 minute TTL (RFC 6749 Section 4.1.2)', async () => {
      const expiredData = {
        ...validOAuth2Data,
        authorizationCodeCreatedAt: new Date(Date.now() - 6 * 60 * 1000), // 6 min ago
      }
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(expiredData)
      await expect(
        service.token({
          grant_type: 'authorization_code',
          code: 'valid-code',
          redirect_uri: 'https://example.com/callback',
          code_verifier: 'v',
        })
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.tokenException).toHaveBeenCalledWith(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: authorization code expired',
        undefined,
        'Authorization code expired',
        {
          authRequestId: 'auth-req-id',
          clientId: 'test-client',
          codeAgeMs: expectAny<number>(Number),
          maxAgeMs: 5 * 60 * 1000,
        }
      )
    })

    it('should accept authorization code within 5 minute window', async () => {
      const recentData = {
        ...validOAuth2Data,
        authorizationCodeCreatedAt: new Date(Date.now() - 4 * 60 * 1000), // 4 min ago
      }
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(recentData)
      const result = await service.token({
        grant_type: 'authorization_code',
        code: 'valid-code',
        redirect_uri: 'https://example.com/callback',
        code_verifier: 'v',
      })
      expect(result.access_token).toBeDefined()
    })

    it('should throw INVALID_REQUEST when redirect_uri does not match stored value (RFC 6749 Section 4.1.3)', async () => {
      await expect(
        service.token({
          grant_type: 'authorization_code',
          code: 'valid-code',
          redirect_uri: 'https://different.com/callback',
          code_verifier: 'v',
        })
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.tokenException).toHaveBeenCalledWith(
        OAuth2TokenErrorCode.INVALID_REQUEST,
        'Invalid request: redirect_uri mismatch',
        undefined,
        'Redirect URI mismatch',
        {
          authRequestId: 'auth-req-id',
          clientId: 'test-client',
          storedRedirectUri: 'https://example.com/callback',
          requestedRedirectUri: 'https://different.com/callback',
        }
      )
    })

    it('should throw INVALID_GRANT when tokens are not stored for the authorization code', async () => {
      const noTokensData = {
        ...validOAuth2Data,
        accessTokenEnc: null,
        refreshTokenEnc: null,
        accessTokenExpiresAt: null,
      }
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(noTokensData)
      await expect(
        service.token({
          grant_type: 'authorization_code',
          code: 'valid-code',
          redirect_uri: 'https://example.com/callback',
          code_verifier: 'v',
        })
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.tokenException).toHaveBeenCalledWith(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: tokens not available for this authorization code',
        undefined,
        'Tokens not available for authorization code',
        {
          authRequestId: 'auth-req-id',
          clientId: 'test-client',
          hasAccessToken: false,
          hasRefreshToken: false,
          hasExpiresAt: false,
        }
      )
    })

    it('should include scope in token response when scope was stored', async () => {
      // RFC 6749 Section 5.1: scope OPTIONAL in response if identical to requested scope
      const result = await service.token({
        grant_type: 'authorization_code',
        code: 'valid-code',
        redirect_uri: 'https://example.com/callback',
        code_verifier: 'v',
      })
      expect(result.scope).toBe('read')
    })

    it('should omit scope from token response when no scope was stored', async () => {
      // RFC 6749 Section 5.1: scope omitted when identical to originally granted scope
      const noScopeData = { ...validOAuth2Data, scope: null }
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(noScopeData)
      const result = await service.token({
        grant_type: 'authorization_code',
        code: 'valid-code',
        redirect_uri: 'https://example.com/callback',
        code_verifier: 'v',
      })
      expect(result.scope).toBeUndefined()
    })

    it('should throw INVALID_GRANT when authorizationCodeCreatedAt is null (missing timestamp)', async () => {
      // CUSTOM PROXY DETAIL: Defensive guard against corrupted DB rows where code exists but timestamp is null
      const nullTimestamp = { ...validOAuth2Data, authorizationCodeCreatedAt: null }
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(nullTimestamp)
      await expect(
        service.token({
          grant_type: 'authorization_code',
          code: 'valid-code',
          redirect_uri: 'https://example.com/callback',
          code_verifier: 'v',
        })
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.tokenException).toHaveBeenCalledWith(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: authorization code missing creation timestamp',
        undefined,
        'Authorization code missing creation timestamp',
        { authRequestId: 'auth-req-id', clientId: 'test-client' }
      )
    })

    it('should clamp negative expires_in to 0 via Math.max (token already expired)', async () => {
      // RFC 6749 Section 5.1: expires_in is the lifetime in seconds of the access token
      const expiredTokenData = {
        ...validOAuth2Data,
        accessTokenExpiresAt: new Date(Date.now() - 60000),
      }
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(expiredTokenData)
      const result = await service.token({
        grant_type: 'authorization_code',
        code: 'valid-code',
        redirect_uri: 'https://example.com/callback',
        code_verifier: 'v',
      })
      expect(result.expires_in).toBe(0)
    })
  })

  // ─── PKCE Validation ───────────────────────────────────────────────────

  /**
   * RFC 7636 Section 4.6 - Server Verifies code_verifier before Returning Tokens
   *
   *   "If the 'code_challenge_method' was 'S256', the received 'code_verifier' is
   *    hashed by SHA-256, base64url-encoded, and then compared to the 'code_challenge'"
   *
   *   "If the 'code_challenge_method' was 'plain', they are compared directly"
   *
   * Security prompt: "During token exchange, verify the code_verifier matches the
   * previously received code_challenge using SHA-256."
   */
  describe('token - PKCE code_verifier verification (RFC 7636 Section 4.6)', () => {
    const pkceOAuth2Data = oauth2DataFactory({
      id: 'auth-req-id',
      clientId: 'test-client',
      redirectUri: 'https://example.com/callback',
      authorizationCode: 'valid-code',
      authorizationCodeCreatedAt: new Date(),
      codeChallenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
      codeChallengeMethod: 'S256',
      accessTokenEnc: 'enc:access',
      refreshTokenEnc: 'enc:refresh',
      accessTokenExpiresAt: new Date(Date.now() + 3600000),
      scope: null,
    })

    beforeEach(() => {
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(pkceOAuth2Data)
      vi.mocked(prisma.oAuth2Data.delete).mockResolvedValue(oauth2DataFactory())
    })

    it('should validate S256 code_verifier by hashing with SHA-256 and base64url encoding', async () => {
      // RFC 7636 Appendix B test vector:
      //   SHA256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") base64url = E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM
      const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'
      const expectedChallenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM' // = SHA256(verifier)
      ;(crypto.timingSafeStringEqual as Mock).mockReturnValue(true)

      await service.token({
        grant_type: 'authorization_code',
        code: 'valid-code',
        redirect_uri: 'https://example.com/callback',
        code_verifier: verifier,
      })

      // The stored challenge and the freshly computed hash are identical for the test vector.
      expect(crypto.timingSafeStringEqual).toHaveBeenCalledWith(
        expectedChallenge,
        expectedChallenge
      )
    })

    it('should throw INVALID_REQUEST when S256 code_verifier does not match challenge', async () => {
      ;(crypto.timingSafeStringEqual as Mock).mockReturnValue(false)

      await expect(
        service.token({
          grant_type: 'authorization_code',
          code: 'valid-code',
          redirect_uri: 'https://example.com/callback',
          code_verifier: 'wrong-verifier-that-does-not-match-challenge-xx',
        })
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.tokenException).toHaveBeenCalledWith(
        OAuth2TokenErrorCode.INVALID_REQUEST,
        'Invalid request: invalid code_verifier',
        undefined,
        'PKCE code_verifier validation failed',
        { codeChallengeMethod: 'S256', hasCodeVerifier: true, hasCodeChallenge: true }
      )
    })

    it('should validate plain code_verifier by direct comparison', async () => {
      const plainData = {
        ...pkceOAuth2Data,
        codeChallenge: 'plain-challenge-value',
        codeChallengeMethod: 'plain',
      }
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(plainData)
      ;(crypto.timingSafeStringEqual as Mock).mockReturnValue(true)

      await service.token({
        grant_type: 'authorization_code',
        code: 'valid-code',
        redirect_uri: 'https://example.com/callback',
        code_verifier: 'plain-challenge-value',
      })

      expect(crypto.timingSafeStringEqual).toHaveBeenCalledWith(
        'plain-challenge-value',
        'plain-challenge-value'
      )
    })

    it('should throw INVALID_REQUEST for unsupported code_challenge_method', async () => {
      const badMethodData = { ...pkceOAuth2Data, codeChallengeMethod: 'SHA1' }
      vi.mocked(prisma.oAuth2Data.findUnique).mockResolvedValue(badMethodData)

      await expect(
        service.token({
          grant_type: 'authorization_code',
          code: 'valid-code',
          redirect_uri: 'https://example.com/callback',
          code_verifier: 'some-verifier-value-that-is-long-enough-chars',
        })
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.tokenException).toHaveBeenCalledWith(
        OAuth2TokenErrorCode.INVALID_REQUEST,
        'Invalid request: invalid code_challenge_method',
        undefined,
        'Invalid code_challenge_method',
        { codeChallengeMethod: 'SHA1', validMethods: ['S256', 'plain'] }
      )
    })
  })

  // ─── refreshToken (via token()) ─────────────────────────────────────────

  /**
   * RFC 6749 Section 6 - Refreshing an Access Token
   *
   *   "The authorization server MUST authenticate the client if client
   *    authentication is included and ensure that the refresh token was
   *    issued to the authenticated client"
   */
  describe('token - refresh_token grant (RFC 6749 Section 6)', () => {
    beforeEach(() => {
      baConfigService.cognito.clientId = 'cognito-client-id'
    })

    it('should throw INVALID_REQUEST when client_id is missing', async () => {
      await expect(
        service.token({
          grant_type: 'refresh_token',
          refresh_token: 'enc-token',
        })
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.tokenException).toHaveBeenCalledWith(
        OAuth2TokenErrorCode.INVALID_REQUEST,
        'Invalid request: client_id required',
        undefined,
        'Missing client_id in refresh token request'
      )
    })

    it('should throw INVALID_GRANT when refresh token decryption fails', async () => {
      ;(crypto.decryptData as Mock).mockImplementation(() => {
        throw new Error('Bad token')
      })
      await expect(
        service.token({
          grant_type: 'refresh_token',
          refresh_token: 'bad-enc',
          client_id: 'cid',
        })
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.tokenException).toHaveBeenCalledWith(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: invalid refresh token',
        undefined,
        'Failed to decrypt refresh token',
        { error: expectAny<Error>(Error), clientId: 'cid' }
      )
    })

    it('should throw INVALID_GRANT when refresh token clientId does not match request client_id', async () => {
      // Sender-constraining: token was issued to a different client
      ;(crypto.decryptData as Mock).mockReturnValue('{"token":"rt","clientId":"other-client"}')
      ;(tokenSerialization.deserializeTokenData as Mock).mockReturnValue({
        token: 'rt',
        clientId: 'other-client',
      })

      await expect(
        service.token({
          grant_type: 'refresh_token',
          refresh_token: 'enc-token',
          client_id: 'my-client',
        })
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.tokenException).toHaveBeenCalledWith(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: invalid refresh token',
        undefined,
        'Refresh token client_id mismatch',
        { clientId: 'my-client', refreshTokenClientId: 'other-client' }
      )
    })

    it('should call Cognito to refresh tokens with the decrypted refresh token', async () => {
      ;(crypto.decryptData as Mock).mockReturnValue('{"token":"real-rt","clientId":"cid"}')
      ;(tokenSerialization.deserializeTokenData as Mock).mockReturnValue({
        token: 'real-rt',
        clientId: 'cid',
      })
      vi.mocked(cognitoSubservice.refreshTokens).mockResolvedValue({
        accessToken: 'new-at',
        idToken: undefined,
      })

      await service.token({
        grant_type: 'refresh_token',
        refresh_token: 'enc',
        client_id: 'cid',
      })
      expect(cognitoSubservice.refreshTokens).toHaveBeenCalledWith('real-rt', 'cognito-client-id')
    })

    it('should throw INVALID_GRANT when Cognito refresh fails', async () => {
      ;(crypto.decryptData as Mock).mockReturnValue('{"token":"rt","clientId":"cid"}')
      ;(tokenSerialization.deserializeTokenData as Mock).mockReturnValue({
        token: 'rt',
        clientId: 'cid',
      })
      vi.mocked(cognitoSubservice.refreshTokens).mockRejectedValue(new Error('Cognito error'))

      await expect(
        service.token({
          grant_type: 'refresh_token',
          refresh_token: 'enc',
          client_id: 'cid',
        })
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.tokenException).toHaveBeenCalledWith(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: unable to refresh access token',
        undefined,
        'Failed to refresh tokens via Cognito',
        { error: expectAny<Error>(Error), clientId: 'cid' }
      )
    })

    it('should return encrypted access token with Bearer type and expires_in', async () => {
      ;(crypto.decryptData as Mock).mockReturnValue('{"token":"rt","clientId":"cid"}')
      ;(tokenSerialization.deserializeTokenData as Mock).mockReturnValue({
        token: 'rt',
        clientId: 'cid',
      })
      vi.mocked(cognitoSubservice.refreshTokens).mockResolvedValue({
        accessToken: 'new-at',
        idToken: undefined,
      })

      const result = await service.token({
        grant_type: 'refresh_token',
        refresh_token: 'enc',
        client_id: 'cid',
      })

      expect(result.token_type).toBe('Bearer')
      expect(result.access_token).toBeDefined()
      expect(result.expires_in).toBeDefined()
    })

    it('should throw INVALID_GRANT when Cognito returns empty string accessToken (falsy)', async () => {
      // Edge case: Cognito returns accessToken='' which is falsy
      ;(crypto.decryptData as Mock).mockReturnValue('{"token":"rt","clientId":"cid"}')
      ;(tokenSerialization.deserializeTokenData as Mock).mockReturnValue({
        token: 'rt',
        clientId: 'cid',
      })
      vi.mocked(cognitoSubservice.refreshTokens).mockResolvedValue({
        accessToken: '',
        idToken: undefined,
      })

      await expect(
        service.token({
          grant_type: 'refresh_token',
          refresh_token: 'enc',
          client_id: 'cid',
        })
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.tokenException).toHaveBeenCalledWith(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: unable to refresh access token',
        undefined,
        'No access token returned from Cognito refresh',
        { clientId: 'cid', hasRefreshToken: true }
      )
    })

    it('should throw INVALID_GRANT when encryption fails after successful refresh', async () => {
      // CUSTOM PROXY DETAIL: AES-256-GCM token encryption failure after a successful refresh from Cognito
      ;(crypto.decryptData as Mock).mockReturnValue('{"token":"rt","clientId":"cid"}')
      ;(tokenSerialization.deserializeTokenData as Mock).mockReturnValue({
        token: 'rt',
        clientId: 'cid',
      })
      vi.mocked(cognitoSubservice.refreshTokens).mockResolvedValue({
        accessToken: 'new-at',
        idToken: undefined,
      })
      ;(crypto.encryptData as Mock).mockImplementation(() => {
        throw new Error('Encryption key missing')
      })

      await expect(
        service.token({
          grant_type: 'refresh_token',
          refresh_token: 'enc',
          client_id: 'cid',
        })
      ).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.tokenException).toHaveBeenCalledWith(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: unable to process access token after refresh',
        undefined,
        'Failed to encrypt access token after refresh',
        { error: expectAny<Error>(Error), clientId: 'cid' }
      )
    })
  })

  // ─── getClientInfo ──────────────────────────────────────────────────────

  describe('getClientInfo', () => {
    it('should return clientId and clientName when client exists', () => {
      const mockClient = createMock<OAuth2Client>({ id: 'cid', name: 'Test App' })
      vi.mocked(clientSubservice.findClientById).mockReturnValue(mockClient)
      const result = service.getClientInfo('cid')
      expect(result).toEqual({ clientId: 'cid', clientName: 'Test App' })
    })

    it('should throw SERVER_ERROR when client is not found', () => {
      vi.mocked(clientSubservice.findClientById).mockReturnValue(undefined)
      expect(() => service.getClientInfo('nonexistent')).toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.authorizationException).toHaveBeenCalledWith(
        OAuth2AuthorizationErrorCode.SERVER_ERROR,
        'Client info could not be retrieved for client_id: nonexistent'
      )
    })
  })

  // ─── token() routing ───────────────────────────────────────────────────

  /**
   * RFC 6749 Section 5.2 - unsupported_grant_type
   */
  describe('token - grant_type routing', () => {
    it('should throw UNSUPPORTED_GRANT_TYPE for unknown grant type', async () => {
      // RFC-valid grant types are a closed union; this simulates a value that slipped past
      // the guard/pipe validation (defence-in-depth), which TypeScript otherwise disallows.
      const unsupportedGrantTypeRequest: TokenRequestDto = {
        grant_type: 'client_credentials' as TokenRequestDto['grant_type'],
        code: 'unused',
        redirect_uri: 'https://example.com/callback',
        code_verifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
      }

      await expect(service.token(unsupportedGrantTypeRequest)).rejects.toThrow(OAuth2Exception)
      expect(oAuth2ErrorThrower.tokenException).toHaveBeenCalledWith(
        OAuth2TokenErrorCode.UNSUPPORTED_GRANT_TYPE,
        'Unsupported grant type',
        undefined,
        'Unsupported grant type. Should have been handled by the guard.'
      )
    })
  })
})
