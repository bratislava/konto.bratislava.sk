import { ErrorEnum, ErrorFactoryService, LineLoggerService } from '@bratislava/log-nest'
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common'
import { plainToInstance } from 'class-transformer'
import { validateSync } from 'class-validator'
import { Request, Response } from 'express'

import alertReporting from '../../utils/constants/error.alerts'
import { OAuth2AuthorizationErrorDto, OAuth2TokenErrorDto } from '../dtos/errors.oauth2.dto'
import { RequestWithAuthorizationData } from '../guards/auth-request-id.guard'
import { OAuth2AuthorizationErrorCode, OAuth2TokenErrorCode } from '../oauth2.error.enum'
import { OAuth2ErrorMetadata, OAuth2Exception } from '../oauth2.exception'
import { OAuth2ClientSubservice } from '../subservices/oauth2-client.subservice'

const USER_AGENT = 'user-agent'

/**
 * Exception filter for OAuth2 error handling per RFC 6749 and RFC 9700
 *
 * RFC 6749 Section 4.1.2.1: Authorization errors MUST redirect to client's redirect_uri
 * RFC 9700: Recommends using 303 See Other for OAuth2 redirects
 *
 * Automatically:
 * - Converts authorization errors to 303 redirects with error parameters
 * - Ensures state parameter is preserved if present in original request
 * - Validates redirect_uri presence before redirecting
 * - Returns 400 JSON errors for token endpoint
 */
@Catch(HttpException)
export class OAuth2ExceptionFilter implements ExceptionFilter {
  private readonly errorFactoryService = new ErrorFactoryService({ alertReporting })

  constructor(
    private readonly oauth2ClientSubservice: OAuth2ClientSubservice,
    private readonly logger: LineLoggerService
  ) {}

  catch(exception: HttpException, host: ArgumentsHost) {
    const ctx = host.switchToHttp()
    const response = ctx.getResponse<Response>()
    const request = ctx.getRequest<Request>()
    // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment -- getStatus() returns the HTTP status as a plain number
    const status: HttpStatus = exception.getStatus()
    const exceptionResponse = exception.getResponse()

    // Extract OAuth2 metadata if this is an OAuth2Exception
    const oauth2Metadata: OAuth2ErrorMetadata =
      exception instanceof OAuth2Exception ? exception.oauth2Metadata : {}

    // Route to appropriate handler and get log object
    let logObject: Record<string, unknown>

    // Handle authorization endpoint errors (redirect)
    if (request.path.includes('/oauth2/authorize') || request.path.includes('/oauth2/continue')) {
      logObject = this.handleAuthorizationError(request, response, status, exceptionResponse)
    } else if (request.path.includes('/oauth2/store') || request.path.includes('/oauth2/info')) {
      logObject = this.handleInternalError(request, response, status, exceptionResponse)
    } else if (request.path.includes('/oauth2/token')) {
      logObject = this.handleTokenError(request, response, status, exceptionResponse)
    } else {
      logObject = {
        method: request.method,
        originalUrl: request.originalUrl,
        statusCode: status,
        userAgent: request.get(USER_AGENT) || '',
        requestBody: this.getLoggableRequestBody(request),
        queryParams: request.query,
        ip: request.ip ?? '<NO IP>',
        error: exceptionResponse,
        message: 'OAuth2 endpoint error - ENDPOINT ERRORS NOT HANDLED!!!.',
        alert: 1,
      }

      response
        .status(status)
        .json(
          typeof exceptionResponse === 'object' ? exceptionResponse : { message: exceptionResponse }
        )
    }

    // Merge log object with OAuth2 metadata and log
    this.logger.error({
      ...logObject,
      consoleMessage: oauth2Metadata.consoleMessage,
      alert: oauth2Metadata.alert,
      ...oauth2Metadata.metadata,
    })
  }

  /**
   * OAuth2 routes are excluded from the request logger middleware, so this filter is the only place
   * their errors get logged. Request bodies carry secrets (`code`, `code_verifier`, `client_secret`,
   * refresh tokens), so only non-secret fields are logged and secrets are reduced to presence flags.
   */
  private getLoggableRequestBody(request: Request): Record<string, unknown> {
    const body: unknown = request.body
    if (typeof body !== 'object' || body === null) {
      return {}
    }
    const fields = body as Record<string, unknown>
    return {
      grantType: fields.grant_type,
      clientId: fields.client_id,
      authRequestId: fields.authRequestId,
      hasCode: fields.code !== undefined,
      hasCodeVerifier: fields.code_verifier !== undefined,
      hasClientSecret: fields.client_secret !== undefined,
      hasRefreshToken: fields.refresh_token !== undefined || fields.refreshToken !== undefined,
    }
  }

  private handleInternalError(
    request: Request,
    response: Response,
    status: HttpStatus,
    exceptionResponse: string | object
  ): Record<string, unknown> {
    const requestWithAuthData = request as RequestWithAuthorizationData
    const errorResponse = this.extractOAuth2AuthorizationError(exceptionResponse, status)

    response.status(status).json(errorResponse)
    return {
      method: request.method,
      originalUrl: request.originalUrl,
      statusCode: status,
      userAgent: request.get(USER_AGENT) || '',
      requestBody: this.getLoggableRequestBody(request),
      queryParams: request.query,
      authRequestData: requestWithAuthData.authorizationRequestData ?? '<NO REQUEST>',
      ip: request.ip ?? '<NO IP>',
      error: errorResponse.error,
      message: 'Internal function failed, sending redirect error.',
      'response-data': errorResponse,
    }
  }

  private extractRedirectUriAndStateFromQuery(request: Request): {
    redirectUri: string | undefined
    state: string | undefined
  } {
    const clientId = request.query.client_id

    if (!clientId || typeof clientId !== 'string') {
      return { redirectUri: undefined, state: undefined }
    }

    const queryRedirectUri = request.query.redirect_uri

    if (!queryRedirectUri || typeof queryRedirectUri !== 'string') {
      return { redirectUri: undefined, state: undefined }
    }

    // Always validate redirect_uri from query against allowed URIs to prevent open redirector vulnerability
    const client = this.oauth2ClientSubservice.findClientById(clientId)
    if (!client?.isRedirectUriAllowed(queryRedirectUri)) {
      return { redirectUri: undefined, state: undefined }
    }

    let queryState: string | undefined = undefined
    if (request.query.state && typeof request.query.state === 'string') {
      queryState = request.query.state
    }

    return { redirectUri: queryRedirectUri, state: queryState }
  }

  /**
   * Handle authorization endpoint errors per RFC 6749 Section 4.1.2.1
   * Redirects to client's redirect_uri with error parameters using 303 per RFC 9700.
   * /oauth2/continue is an XHR, which cannot follow a cross-origin redirect, so it gets JSON.
   */
  private handleAuthorizationError(
    request: Request,
    response: Response,
    status: HttpStatus,
    exceptionResponse: string | object
  ): Record<string, unknown> {
    const requestWithAuthData = request as RequestWithAuthorizationData
    let redirectUri = requestWithAuthData.authorizationRequestData?.redirect_uri
    let state = requestWithAuthData.authorizationRequestData?.state

    // Always validate redirect_uri from query against allowed URIs to prevent open redirector vulnerability
    if (!redirectUri) {
      const queryRedirectUriAndState = this.extractRedirectUriAndStateFromQuery(request)
      redirectUri = queryRedirectUriAndState.redirectUri
      state = queryRedirectUriAndState.state
    }

    // Extract or construct OAuth2 error response
    const errorResponse = this.extractOAuth2AuthorizationError(exceptionResponse, status)

    // RFC 6749 Section 4.1.2.1: If redirect_uri is invalid/missing, return error directly
    // (do not redirect to prevent open redirector vulnerability)
    if (!redirectUri) {
      response.status(status).json(errorResponse)
      return {
        method: request.method,
        originalUrl: request.originalUrl,
        statusCode: status,
        userAgent: request.get(USER_AGENT) || '',
        requestBody: this.getLoggableRequestBody(request),
        queryParams: request.query,
        authRequestData: requestWithAuthData.authorizationRequestData ?? '<NO REQUEST>',
        ip: request.ip ?? '<NO IP>',
        error: exceptionResponse,
        message: 'Authorization error without redirect_uri, returning direct error',
        hasRedirectUri: false,
        responseData: errorResponse,
      }
    }

    // RFC 6749 Section 4.1.2.1: state is REQUIRED if present in request
    if (state) {
      if (errorResponse.state && errorResponse.state !== state) {
        this.logger.warn(
          this.errorFactoryService.InternalServerErrorException({
            errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
            message: 'State mismatch detected, using original request state',
            console: { originalState: state, errorState: errorResponse.state },
          })
        )
      }
      errorResponse.state = state
    }

    // Build redirect URL with error parameters
    const redirectUrl = this.buildErrorRedirectUrl(redirectUri, errorResponse)

    let statusCode: HttpStatus
    if (request.path.includes('/oauth2/continue')) {
      statusCode = HttpStatus.BAD_REQUEST
      response.status(statusCode).json({
        error: errorResponse.error,
        error_description: errorResponse.error_description,
        error_uri: errorResponse.error_uri,
        state: errorResponse.state,
        redirectUrl,
      })
    } else {
      // RFC 9700: Use 303 See Other for OAuth2 redirects
      statusCode = HttpStatus.SEE_OTHER
      response.redirect(statusCode, redirectUrl)
    }

    return {
      method: request.method,
      originalUrl: request.originalUrl,
      statusCode,
      userAgent: request.get(USER_AGENT) || '',
      requestBody: this.getLoggableRequestBody(request),
      queryParams: request.query,
      authRequestData: requestWithAuthData.authorizationRequestData ?? '<NO REQUEST>',
      ip: request.ip ?? '<NO IP>',
      error: errorResponse.error,
      message: 'Authorization failed, sending redirect error.',
      redirectUrl,
      hasRedirectUri: !!redirectUri,
      'response-data': { redirectUrl, errorResponse },
    }
  }

  /**
   * Handle token endpoint errors per RFC 6749 Section 5.2
   * Returns 400 Bad Request with JSON body (except invalid_client which returns 401)
   */
  private handleTokenError(
    request: Request,
    response: Response,
    status: HttpStatus,
    exceptionResponse: string | object
  ): Record<string, unknown> {
    const errorResponse = this.extractOAuth2TokenError(exceptionResponse, status)

    // RFC 6749 Section 5.2: invalid_client errors should return 401 with WWW-Authenticate header
    // when client authentication fails
    let statusCode = HttpStatus.BAD_REQUEST
    if (errorResponse.error === OAuth2TokenErrorCode.INVALID_CLIENT) {
      statusCode = HttpStatus.UNAUTHORIZED

      // RFC 6749: Include WWW-Authenticate header indicating supported authentication schemes
      // This server supports HTTP Basic authentication for client credentials
      response.setHeader('WWW-Authenticate', 'Basic realm="OAuth2 Token Endpoint"')
    }

    response
      .status(statusCode)
      .header('Content-Type', 'application/json;charset=UTF-8')
      .json(errorResponse)

    return {
      method: request.method,
      originalUrl: request.originalUrl,
      statusCode,
      userAgent: request.get(USER_AGENT) || '',
      requestBody: this.getLoggableRequestBody(request),
      queryParams: request.query,
      ip: request.ip ?? '<NO IP>',
      error: errorResponse.error,
      message: 'Returning token endpoint error',
      hasRedirectUri: false,
      responseData: errorResponse,
    }
  }

  /**
   * Extract OAuth2 authorization error from exception response
   */
  private extractOAuth2AuthorizationError(
    exceptionResponse: string | object,
    status: HttpStatus
  ): OAuth2AuthorizationErrorDto {
    let errorResponse: OAuth2AuthorizationErrorDto

    if (typeof exceptionResponse === 'object') {
      // Try to transform and validate the response as OAuth2AuthorizationErrorDto
      const candidate = plainToInstance(OAuth2AuthorizationErrorDto, exceptionResponse)
      const errors = validateSync(candidate, { skipMissingProperties: false })

      if (errors.length === 0) {
        // It's already a valid OAuth2 error format, extract plain values
        errorResponse = {
          error: candidate.error,
          error_description: candidate.error_description,
          error_uri: candidate.error_uri,
          state: candidate.state,
        }
        return errorResponse
      }

      // Check if response has a message property (standard NestJS error format)
      const message = this.extractMessageFromObject(exceptionResponse)
      const error = this.mapStatusToAuthorizationError(status)
      errorResponse = {
        error,
        error_description: message,
      }
    } else {
      // Map HTTP status to OAuth2 error code
      const error = this.mapStatusToAuthorizationError(status)
      errorResponse = {
        error,
        error_description: exceptionResponse,
      }
    }

    // Validate the created error response
    const validationInstance = plainToInstance(OAuth2AuthorizationErrorDto, errorResponse)
    const validationErrors = validateSync(validationInstance, { skipMissingProperties: true })
    if (validationErrors.length > 0) {
      this.logger.warn(
        this.errorFactoryService.InternalServerErrorException({
          errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
          message: 'Failed to create valid OAuth2AuthorizationErrorDto',
          console: { validationErrors: validationErrors.map((e) => e.toString()) },
        })
      )
      // Fallback to a valid error
      return {
        error: OAuth2AuthorizationErrorCode.SERVER_ERROR,
        error_description: 'An error occurred',
      }
    }

    return errorResponse
  }

  /**
   * Extract OAuth2 token error from exception response
   */
  private extractOAuth2TokenError(
    exceptionResponse: string | object,
    status: HttpStatus
  ): OAuth2TokenErrorDto {
    let errorResponse: OAuth2TokenErrorDto

    if (typeof exceptionResponse === 'object') {
      // Try to transform and validate the response as OAuth2TokenErrorDto
      const candidate = plainToInstance(OAuth2TokenErrorDto, exceptionResponse)
      const errors = validateSync(candidate, { skipMissingProperties: false })

      if (errors.length === 0) {
        // It's already a valid OAuth2 error format, extract plain values
        errorResponse = {
          error: candidate.error,
          error_description: candidate.error_description,
          error_uri: candidate.error_uri,
        }
        return errorResponse
      }
      // Check if response has a message property (standard NestJS error format)
      const message = this.extractMessageFromObject(exceptionResponse)
      const error = this.mapStatusToTokenError(status)
      errorResponse = {
        error,
        error_description: message,
      }
    } else {
      // Map HTTP status to OAuth2 error code
      const error = this.mapStatusToTokenError(status)
      errorResponse = {
        error,
        error_description: exceptionResponse,
      }
    }

    // Validate the created error response
    const validationInstance = plainToInstance(OAuth2TokenErrorDto, errorResponse)
    const validationErrors = validateSync(validationInstance, { skipMissingProperties: true })
    if (validationErrors.length > 0) {
      this.logger.warn(
        this.errorFactoryService.InternalServerErrorException({
          errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
          message: 'Failed to create valid OAuth2TokenErrorDto',
          console: { validationErrors: validationErrors.map((e) => e.toString()) },
        })
      )
      // Fallback to a valid error
      return {
        error: OAuth2TokenErrorCode.INVALID_REQUEST,
        error_description: 'An error occurred',
      }
    }

    return errorResponse
  }

  /**
   * Safely extract message from an object response
   */
  private extractMessageFromObject(obj: object): string {
    if ('message' in obj && typeof obj.message === 'string') {
      return obj.message
    }
    if ('error_description' in obj && typeof obj.error_description === 'string') {
      return obj.error_description
    }
    return 'An error occurred'
  }

  /**
   * Build redirect URL with error parameters
   */
  private buildErrorRedirectUrl(
    redirectUri: string,
    errorResponse: OAuth2AuthorizationErrorDto
  ): string {
    const url = new URL(redirectUri)

    url.searchParams.set('error', errorResponse.error)

    if (errorResponse.error_description) {
      url.searchParams.set('error_description', errorResponse.error_description)
    }

    if (errorResponse.state) {
      url.searchParams.set('state', errorResponse.state)
    }

    if (errorResponse.error_uri) {
      url.searchParams.set('error_uri', errorResponse.error_uri)
    }

    return url.toString()
  }

  /**
   * Map HTTP status code to OAuth2 authorization error code
   */
  private mapStatusToAuthorizationError(status: HttpStatus): OAuth2AuthorizationErrorCode {
    // Only map specific status codes; all others go to default (SERVER_ERROR). Disable exhaustiveness so we don't have to list every HttpStatus.

    // eslint-disable-next-line @typescript-eslint/switch-exhaustiveness-check -- intentional: unmapped status codes are handled by default case
    switch (status) {
      case HttpStatus.BAD_REQUEST:
      case HttpStatus.NOT_FOUND:
        return OAuth2AuthorizationErrorCode.INVALID_REQUEST
      case HttpStatus.UNAUTHORIZED:
      case HttpStatus.FORBIDDEN:
        return OAuth2AuthorizationErrorCode.ACCESS_DENIED
      case HttpStatus.INTERNAL_SERVER_ERROR:
      case HttpStatus.SERVICE_UNAVAILABLE:
        return OAuth2AuthorizationErrorCode.SERVER_ERROR
      case HttpStatus.GATEWAY_TIMEOUT:
        return OAuth2AuthorizationErrorCode.TEMPORARILY_UNAVAILABLE
      default:
        return OAuth2AuthorizationErrorCode.SERVER_ERROR
    }
  }

  /**
   * Map HTTP status code to OAuth2 token error code
   */
  private mapStatusToTokenError(status: HttpStatus): OAuth2TokenErrorCode {
    // Only map specific status codes; all others go to default (INVALID_REQUEST). Disable exhaustiveness so we don't have to list every HttpStatus.

    // eslint-disable-next-line @typescript-eslint/switch-exhaustiveness-check -- intentional: unmapped status codes are handled by default case
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return OAuth2TokenErrorCode.INVALID_REQUEST
      case HttpStatus.UNAUTHORIZED:
        return OAuth2TokenErrorCode.INVALID_CLIENT
      case HttpStatus.FORBIDDEN:
        return OAuth2TokenErrorCode.UNAUTHORIZED_CLIENT
      default:
        return OAuth2TokenErrorCode.INVALID_REQUEST
    }
  }
}
