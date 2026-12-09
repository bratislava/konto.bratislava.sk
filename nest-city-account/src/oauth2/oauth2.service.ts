import { createHash, randomBytes } from 'node:crypto'

import { LineLoggerService } from '@bratislava/log-nest'
import { Injectable } from '@nestjs/common'
import * as jwt from 'jsonwebtoken'

import BaConfigService from '../config/ba-config.service'
import { PrismaService } from '../prisma/prisma.service'
import { decryptData, encryptData, timingSafeStringEqual } from '../utils/crypto'
import { CognitoSubservice } from '../utils/subservices/cognito.subservice'
import { deserializeTokenData, serializeTokenData, TokenData } from '../utils/tokenSerialization'
import {
  AuthorizationRequestDto,
  RefreshTokenRequestDto,
  TokenRequestDto,
  TokenRequestUnion,
} from './dtos/requests.oauth2.dto'
import {
  AuthorizationResponseDto,
  ClientInfoResponseDto,
  TokenResponseDto,
} from './dtos/responses.oauth2.dto'
import { OAuth2AuthorizationErrorCode, OAuth2TokenErrorCode } from './oauth2.error.enum'
import { OAuth2ErrorThrower } from './oauth2-error.thrower'
import {
  OAuth2ClientAllowedScopes,
  OAuth2ClientSubservice,
} from './subservices/oauth2-client.subservice'
import { OAuth2ValidationSubservice } from './subservices/oauth2-validation.subservice'

@Injectable()
export class OAuth2Service {
  constructor(
    private readonly oAuth2ErrorThrower: OAuth2ErrorThrower,
    private readonly prisma: PrismaService,
    private readonly cognitoSubservice: CognitoSubservice,
    private readonly validationSubservice: OAuth2ValidationSubservice,
    private readonly baConfigService: BaConfigService,
    private readonly oAuth2ClientSubservice: OAuth2ClientSubservice,
    private readonly logger: LineLoggerService
  ) {}

  /**
   * Store OAuth2 authorization request parameters and return its ID
   *
   * @returns Authorization request ID that references the stored authorization request
   */
  async storeAuthorizationRequest(request: AuthorizationRequestDto): Promise<string> {
    this.logger.debug('Processing authorization request', { client_id: request.client_id })

    const storedRequest = await this.prisma.oAuth2Data.create({
      data: {
        responseType: request.response_type,
        clientId: request.client_id,
        redirectUri: request.redirect_uri,
        scope: request.scope || null,
        state: request.state || null,
        codeChallenge: request.code_challenge,
        codeChallengeMethod: request.code_challenge_method,
      },
    })

    this.logger.debug('Authorization request stored', {
      authRequestId: storedRequest.id,
      clientId: request.client_id,
    })

    return storedRequest.id
  }

  /**
   * Load authorization request parameters from database using authorization request ID
   *
   * @param authRequestId - ID of the stored authorization request
   * @returns Authorization request parameters or undefined if not found
   */
  async loadAuthorizationRequest(
    authRequestId: string
  ): Promise<AuthorizationRequestDto | undefined> {
    this.logger.debug('Loading authorization request from database', { authRequestId })

    const storedRequest = await this.prisma.oAuth2Data.findUnique({
      where: { id: authRequestId },
    })

    // A cron job (deleteOldOAuth2Data) handles expiry in tasks service after at
    // most 2 months by deleting the whole entry.

    if (!storedRequest) {
      this.logger.debug('Authorization request not found', { authRequestId })
      return undefined
    }

    const request: AuthorizationRequestDto = {
      response_type: storedRequest.responseType,
      client_id: storedRequest.clientId,
      redirect_uri: storedRequest.redirectUri,
      scope: storedRequest.scope || undefined,
      state: storedRequest.state || undefined,
      code_challenge: storedRequest.codeChallenge,
      code_challenge_method: storedRequest.codeChallengeMethod,
    }

    return request
  }

  /**
   * Store tokens for an authorization request
   * Called by POST /oauth2/store endpoint to store tokens before authorization grant generation
   *
   * @param userSub - Cognito sub of the logged-in caller; the tokens must belong to this user
   */
  async storeTokensForAuthRequest(
    authRequestId: string,
    clientId: string,
    refreshToken: string,
    userSub: string
  ): Promise<void> {
    this.logger.debug('Storing tokens for authorization request', {
      authRequestId,
      clientId,
      hasRefreshToken: !!refreshToken,
      refreshTokenLength: refreshToken.length || 0,
    })

    // Ensure the authorization request exists
    const existingRequest = await this.prisma.oAuth2Data.findUnique({
      where: { id: authRequestId },
      select: { id: true },
    })
    if (!existingRequest) {
      throw this.oAuth2ErrorThrower.authorizationException(
        OAuth2AuthorizationErrorCode.SERVER_ERROR,
        'Authorization server error: unknown authorization request',
        undefined,
        'Unknown authorization request ID',
        { authRequestId }
      )
    }

    let refreshed: { accessToken?: string; idToken?: string }
    try {
      refreshed = await this.cognitoSubservice.refreshTokens(
        refreshToken,
        this.baConfigService.cognito.clientId
      )
    } catch (error) {
      throw this.oAuth2ErrorThrower.authorizationException(
        OAuth2AuthorizationErrorCode.SERVER_ERROR,
        'Authorization server error: failed to process tokens',
        undefined,
        'Failed to refresh tokens via Cognito',
        { error, authRequestId }
      )
    }

    if (!refreshed.accessToken) {
      throw this.oAuth2ErrorThrower.authorizationException(
        OAuth2AuthorizationErrorCode.SERVER_ERROR,
        'Authorization server error: failed to process tokens',
        undefined,
        'No access token returned from Cognito refresh',
        { authRequestId, hasRefreshToken: !!refreshToken }
      )
    }

    const tokenSub = this.extractJwtSub(refreshed.accessToken)
    if (tokenSub !== userSub) {
      throw this.oAuth2ErrorThrower.authorizationException(
        OAuth2AuthorizationErrorCode.ACCESS_DENIED,
        'Tokens do not belong to the logged-in user',
        undefined,
        'Refresh token subject does not match the authenticated user',
        { authRequestId }
      )
    }

    // Extract expiration from JWT access token; if not present, assume 1 hour
    const accessTokenExpiresAt =
      this.extractJwtExpiration(refreshed.accessToken) ?? new Date(Date.now() + 60 * 60 * 1000)

    // Encrypt tokens; encryptData can fail if CRYPTO_SECRET_KEY is not set
    let accessTokenEnc: string
    let idTokenEnc: string | null = null
    let refreshTokenEnc: string
    try {
      accessTokenEnc = encryptData(serializeTokenData(refreshed.accessToken, clientId))
      if (refreshed.idToken) {
        idTokenEnc = encryptData(serializeTokenData(refreshed.idToken, clientId))
      }
      refreshTokenEnc = encryptData(serializeTokenData(refreshToken, clientId))
    } catch (error) {
      throw this.oAuth2ErrorThrower.authorizationException(
        OAuth2AuthorizationErrorCode.SERVER_ERROR,
        'Authorization server error: failed to process tokens',
        undefined,
        'Failed to encrypt tokens',
        { error, authRequestId }
      )
    }

    // Conditional: another user must not replace the owner's tokens, and once a code exists the
    // tokens it will be exchanged for must not change
    const updated = await this.prisma.oAuth2Data.updateMany({
      where: {
        id: authRequestId,
        authorizationCode: null,
        OR: [{ userSub: null }, { userSub }],
      },
      data: {
        accessTokenEnc,
        accessTokenExpiresAt,
        idTokenEnc,
        refreshTokenEnc,
        userSub,
      },
    })
    if (updated.count !== 1) {
      throw this.oAuth2ErrorThrower.authorizationException(
        OAuth2AuthorizationErrorCode.ACCESS_DENIED,
        'Authorization request belongs to a different user or is already completed',
        undefined,
        'Token store refused: request owned by another user or code already issued',
        { authRequestId }
      )
    }
  }

  private extractJwtSub(jwtToken: string): string | undefined {
    const decoded = jwt.decode(jwtToken) as jwt.JwtPayload | null
    return typeof decoded?.sub === 'string' ? decoded.sub : undefined
  }

  private extractJwtExpiration(jwtToken: string): Date | undefined {
    const decoded = jwt.decode(jwtToken) as jwt.JwtPayload | null
    if (typeof decoded?.exp === 'number') {
      return new Date(decoded.exp * 1000)
    }
    return undefined
  }

  /**
   * Build frontend redirect URL for authorization request
   * Includes redirect_uri and state for frontend error handling
   *
   * @param request - Authorization request DTO with all parameters
   * @param authRequestId - ID of the stored authorization request
   * @returns Redirect URL to frontend with authRequestId and isOAuth flag
   */
  buildLoginRedirectUrl(request: AuthorizationRequestDto, authRequestId: string): string {
    const redirectUrl = new URL(this.baConfigService.oauth2.loginUrl)
    redirectUrl.searchParams.set('authRequestId', authRequestId)
    redirectUrl.searchParams.set('isOAuth', 'true')
    if (
      request.scope &&
      request.scope.split(' ').includes(OAuth2ClientAllowedScopes.IDENTITY_VERIFIED)
    ) {
      redirectUrl.searchParams.set('isIdentityVerificationRequired', 'true')
    }
    return redirectUrl.toString()
  }

  /**
   * Continue authorization flow after tokens are stored
   * Checks the tokens are stored and belong to the caller, then generates the authorization code
   *
   * @param authRequestId - ID of the authorization request
   * @param authorizationRequest - Authorization request parameters (already validated)
   * @param userSub - Cognito sub of the logged-in caller; must match the user whose tokens were stored
   * @returns Authorization response DTO with code and state (if present)
   */
  async continueAuthorization(
    authRequestId: string,
    authorizationRequest: AuthorizationRequestDto,
    userSub: string
  ): Promise<AuthorizationResponseDto> {
    this.logger.debug('Continuing authorization flow', {
      client_id: authorizationRequest.client_id,
      authRequestId,
    })

    const storedRequest = await this.prisma.oAuth2Data.findUnique({
      where: { id: authRequestId },
      select: {
        userSub: true,
        accessTokenEnc: true,
        refreshTokenEnc: true,
        accessTokenExpiresAt: true,
      },
    })

    if (
      !storedRequest?.userSub ||
      !storedRequest.accessTokenEnc ||
      !storedRequest.refreshTokenEnc ||
      !storedRequest.accessTokenExpiresAt
    ) {
      throw this.oAuth2ErrorThrower.authorizationException(
        OAuth2AuthorizationErrorCode.SERVER_ERROR,
        'Authorization server error: unable to provide tokens for this authorization request',
        undefined,
        'Tokens not stored for authorization request',
        { authRequestId }
      )
    }

    // Knowing the authRequestId is not enough to get the code. The code itself is not bound to the
    // user, which relies on it only ever being delivered to the client's registered redirect_uri.
    if (storedRequest.userSub !== userSub) {
      throw this.oAuth2ErrorThrower.authorizationException(
        OAuth2AuthorizationErrorCode.ACCESS_DENIED,
        'Authorization request belongs to a different user',
        undefined,
        'Authenticated user does not match the user whose tokens were stored',
        { authRequestId }
      )
    }

    const authorizationCode = randomBytes(64).toString('base64url')

    // Conditional on userSub in case the owner changed since the check above
    const updated = await this.prisma.oAuth2Data.updateMany({
      where: { id: authRequestId, userSub },
      data: { authorizationCode, authorizationCodeCreatedAt: new Date() },
    })
    if (updated.count !== 1) {
      throw this.oAuth2ErrorThrower.authorizationException(
        OAuth2AuthorizationErrorCode.ACCESS_DENIED,
        'Authorization request belongs to a different user',
        undefined,
        'Authenticated user does not match the user whose tokens were stored',
        { authRequestId }
      )
    }

    this.logger.debug('Authorization code generated and stored', {
      authRequestId,
      client_id: authorizationRequest.client_id,
    })

    const response: AuthorizationResponseDto = {
      code: authorizationCode,
      ...(authorizationRequest.state && { state: authorizationRequest.state }),
    }

    return response
  }

  /**
   * Build client redirect URL for authorization response
   * Implements RFC 6749 Section 4.1.2
   *
   * @param redirectUri - Client's redirect URI (validated in guard)
   * @param response - Authorization response DTO
   * @returns Redirect URL to client's redirect_uri with code and state query parameters
   */
  buildAuthorizationResponseRedirectUrl(
    redirectUri: string,
    response: AuthorizationResponseDto
  ): string {
    const redirectUrl = new URL(redirectUri)
    redirectUrl.searchParams.set('code', response.code)
    if (response.state) {
      redirectUrl.searchParams.set('state', response.state)
    }
    return redirectUrl.toString()
  }

  /**
   * Handle OAuth2 token request
   * Routes to appropriate handler based on grant_type
   * Implements RFC 6749 Section 5
   *
   * @param request - Token request DTO (client_id should already be normalized from Basic Auth if needed)
   * @returns Token response DTO per RFC 6749 Section 5.1
   */
  async token(request: TokenRequestUnion): Promise<TokenResponseDto> {
    this.logger.debug('Processing token request', { grant_type: request.grant_type })

    switch (request.grant_type) {
      case 'authorization_code':
        return this.exchangeCode(request)
      case 'refresh_token':
        return this.refreshToken(request)
      default:
        throw this.oAuth2ErrorThrower.tokenException(
          OAuth2TokenErrorCode.UNSUPPORTED_GRANT_TYPE,
          `Unsupported grant type`,
          undefined,
          'Unsupported grant type. Should have been handled by the guard.'
        )
    }
  }

  /**
   * Exchange authorization code for access token (with PKCE)
   * Implements RFC 7636 Section 4.3
   *
   * @returns Token response DTO with access_token, refresh_token, etc.
   */
  async exchangeCode(request: TokenRequestDto): Promise<TokenResponseDto> {
    this.logger.debug('Processing token exchange request', { hasCode: !!request.code })

    const oauth2Data = await this.prisma.oAuth2Data.findUnique({
      where: { authorizationCode: request.code },
    })

    if (!oauth2Data) {
      throw this.oAuth2ErrorThrower.tokenException(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: authorization code not found',
        undefined,
        'Authorization code not found',
        { hasCode: !!request.code }
      )
    }

    // Delete immediately after finding the code to prevent race conditions (RFC 6749: codes are single-use)
    // If deletion fails (e.g., already deleted by another request), the code was invalid anyway
    try {
      await this.prisma.oAuth2Data.delete({
        where: { id: oauth2Data.id },
      })
    } catch (deleteError) {
      // Code was already used or deleted - treat as invalid grant
      throw this.oAuth2ErrorThrower.tokenException(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: authorization code already used or deleted',
        undefined,
        'Authorization code already used or deleted',
        {
          error: deleteError,
          authRequestId: oauth2Data.id,
          clientId: oauth2Data.clientId,
        }
      )
    }

    if (!oauth2Data.authorizationCodeCreatedAt) {
      throw this.oAuth2ErrorThrower.tokenException(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: authorization code missing creation timestamp',
        undefined,
        'Authorization code missing creation timestamp',
        {
          authRequestId: oauth2Data.id,
          clientId: oauth2Data.clientId,
        }
      )
    }
    const maxAge = 5 * 60 * 1000 // 5 minutes
    const codeAge = Date.now() - oauth2Data.authorizationCodeCreatedAt.getTime()
    if (codeAge > maxAge) {
      throw this.oAuth2ErrorThrower.tokenException(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: authorization code expired',
        undefined,
        'Authorization code expired',
        {
          authRequestId: oauth2Data.id,
          clientId: oauth2Data.clientId,
          codeAgeMs: codeAge,
          maxAgeMs: maxAge,
        }
      )
    }

    if (oauth2Data.redirectUri !== request.redirect_uri) {
      throw this.oAuth2ErrorThrower.tokenException(
        OAuth2TokenErrorCode.INVALID_REQUEST,
        'Invalid request: redirect_uri mismatch',
        undefined,
        'Redirect URI mismatch',
        {
          authRequestId: oauth2Data.id,
          clientId: oauth2Data.clientId,
          storedRedirectUri: oauth2Data.redirectUri,
          requestedRedirectUri: request.redirect_uri,
        }
      )
    }

    this.validatePkce(
      request.code_verifier,
      oauth2Data.codeChallenge,
      oauth2Data.codeChallengeMethod
    )

    if (
      !oauth2Data.accessTokenEnc ||
      !oauth2Data.refreshTokenEnc ||
      !oauth2Data.accessTokenExpiresAt
    ) {
      throw this.oAuth2ErrorThrower.tokenException(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: tokens not available for this authorization code',
        undefined,
        'Tokens not available for authorization code',
        {
          authRequestId: oauth2Data.id,
          clientId: oauth2Data.clientId,
          hasAccessToken: !!oauth2Data.accessTokenEnc,
          hasRefreshToken: !!oauth2Data.refreshTokenEnc,
          hasExpiresAt: !!oauth2Data.accessTokenExpiresAt,
        }
      )
    }

    const expiresIn = Math.floor((oauth2Data.accessTokenExpiresAt.getTime() - Date.now()) / 1000)

    this.logger.debug('Authorization code exchanged successfully', {
      clientId: oauth2Data.clientId,
    })

    // Build and return response
    const response: TokenResponseDto = {
      access_token: oauth2Data.accessTokenEnc,
      token_type: 'Bearer',
      expires_in: Math.max(0, expiresIn),
      refresh_token: oauth2Data.refreshTokenEnc,
      ...(oauth2Data.scope && { scope: oauth2Data.scope }),
    }

    return response
  }

  /**
   * Validate PKCE code_verifier against stored code_challenge
   * Implements RFC 7636 Section 4.6
   *
   * @param codeVerifier - The code verifier from the token request
   * @param codeChallenge - The code challenge stored during authorization
   * @param codeChallengeMethod - The challenge method ('S256' or 'plain')
   */
  private validatePkce(
    codeVerifier: string,
    codeChallenge: string,
    codeChallengeMethod: string
  ): void {
    let expectedChallenge: string

    if (codeChallengeMethod === 'S256') {
      // S256: SHA256(code_verifier) base64url-encoded
      const hash = createHash('sha256').update(codeVerifier).digest()
      expectedChallenge = hash.toString('base64url')
    } else if (codeChallengeMethod === 'plain') {
      // Plain: code_verifier itself
      expectedChallenge = codeVerifier
    } else {
      throw this.oAuth2ErrorThrower.tokenException(
        OAuth2TokenErrorCode.INVALID_REQUEST,
        'Invalid request: invalid code_challenge_method',
        undefined,
        'Invalid code_challenge_method',
        { codeChallengeMethod, validMethods: ['S256', 'plain'] }
      )
    }

    if (!timingSafeStringEqual(codeChallenge, expectedChallenge)) {
      throw this.oAuth2ErrorThrower.tokenException(
        OAuth2TokenErrorCode.INVALID_REQUEST,
        'Invalid request: invalid code_verifier',
        undefined,
        'PKCE code_verifier validation failed',
        {
          codeChallengeMethod,
          hasCodeVerifier: !!codeVerifier,
          hasCodeChallenge: !!codeChallenge,
        }
      )
    }
  }

  /**
   * Refresh access token using refresh token
   * Implements RFC 6749 Section 6
   *
   * @param request - Refresh token request DTO
   * @returns Token response DTO with new access_token and expiration time
   */
  async refreshToken(request: RefreshTokenRequestDto): Promise<TokenResponseDto> {
    const clientId = request.client_id
    this.logger.debug('Processing refresh token request', {
      grant_type: request.grant_type,
      hasRefreshToken: !!request.refresh_token,
      clientId,
    })

    if (!clientId) {
      throw this.oAuth2ErrorThrower.tokenException(
        OAuth2TokenErrorCode.INVALID_REQUEST,
        'Invalid request: client_id required',
        undefined,
        'Missing client_id in refresh token request'
      )
    }

    let refreshTokenData: TokenData
    try {
      refreshTokenData = deserializeTokenData(decryptData(request.refresh_token))
    } catch (error) {
      throw this.oAuth2ErrorThrower.tokenException(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: invalid refresh token',
        undefined,
        'Failed to decrypt refresh token',
        { error, clientId }
      )
    }

    if (refreshTokenData.clientId !== clientId) {
      throw this.oAuth2ErrorThrower.tokenException(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: invalid refresh token',
        undefined,
        'Refresh token client_id mismatch',
        { clientId, refreshTokenClientId: refreshTokenData.clientId }
      )
    }

    let refreshed: { accessToken?: string; idToken?: string }
    try {
      refreshed = await this.cognitoSubservice.refreshTokens(
        refreshTokenData.token,
        this.baConfigService.cognito.clientId
      )
    } catch (error) {
      throw this.oAuth2ErrorThrower.tokenException(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: unable to refresh access token',
        undefined,
        'Failed to refresh tokens via Cognito',
        { error, clientId }
      )
    }

    if (!refreshed.accessToken) {
      throw this.oAuth2ErrorThrower.tokenException(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: unable to refresh access token',
        undefined,
        'No access token returned from Cognito refresh',
        { clientId, hasRefreshToken: !!refreshTokenData.token }
      )
    }

    // Compute expires_in from JWT exp (default 3600 if missing)
    const expDate = this.extractJwtExpiration(refreshed.accessToken)
    const expiresIn = expDate
      ? Math.max(0, Math.floor((expDate.getTime() - Date.now()) / 1000))
      : 3600
    let accessTokenEnc: string
    try {
      accessTokenEnc = encryptData(serializeTokenData(refreshed.accessToken, clientId))
    } catch (error) {
      throw this.oAuth2ErrorThrower.tokenException(
        OAuth2TokenErrorCode.INVALID_GRANT,
        'Invalid grant: unable to process access token after refresh',
        undefined,
        'Failed to encrypt access token after refresh',
        { error, clientId }
      )
    }

    const response: TokenResponseDto = {
      access_token: accessTokenEnc,
      token_type: 'Bearer',
      expires_in: expiresIn,
    }

    return response
  }

  /**
   * Get client information (id and name) by client ID
   *
   * @param clientId - The client identifier
   * @returns Client information with id and name
   * @throws OAuth2AuthorizationException if client is not found
   */
  getClientInfo(clientId: string): ClientInfoResponseDto {
    const client = this.oAuth2ClientSubservice.findClientById(clientId)
    if (!client) {
      throw this.oAuth2ErrorThrower.authorizationException(
        OAuth2AuthorizationErrorCode.SERVER_ERROR,
        `Client info could not be retrieved for client_id: ${clientId}`
      )
    }

    return {
      clientId: client.id,
      clientName: client.name,
    }
  }
}
