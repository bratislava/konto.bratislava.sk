import { LineLoggerService } from '@bratislava/log-nest'
import { createMock } from '@golevelup/ts-vitest'
import { ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common'
import { Test, TestingModule } from '@nestjs/testing'
import { Response } from 'express'
import type { Mock } from 'vitest'

import { expectAny, expectObjectContaining, expectStringContaining } from '../../__tests__/matchers'
import { AuthorizationRequestDto } from '../dtos/requests.oauth2.dto'
import { OAuth2AuthorizationErrorCode, OAuth2TokenErrorCode } from '../oauth2.error.enum'
import { OAuth2Exception } from '../oauth2.exception'
import { OAuth2Client, OAuth2ClientSubservice } from '../subservices/oauth2-client.subservice'
import { OAuth2ExceptionFilter } from './oauth2-exception.filter'

interface MockOAuth2Request {
  path: string
  method: string
  originalUrl: string
  body: Record<string, unknown>
  query: Record<string, unknown>
  headers: Record<string, unknown>
  ip: string | undefined
  get: Mock<(...args: [string]) => string | undefined>
  authorizationRequestData?: Partial<AuthorizationRequestDto>
}

describe('OAuth2ExceptionFilter', () => {
  let filter: OAuth2ExceptionFilter
  let logger: LineLoggerService
  let oauth2ClientSubservice: OAuth2ClientSubservice
  let mockResponse: Response
  let mockRequest: MockOAuth2Request
  let mockArgumentsHost: ArgumentsHost

  /**
   * Everything the filter sent to the client, captured by the recording
   * response mock below. Tests read this plain object instead of digging
   * through Vitest `mock.calls`. `JSON.stringify(sentResponse)` is exactly the
   * complete client-visible output (status, headers, redirect, json body),
   * which is what the "no internal data leaks" tests assert against.
   */
  let sentResponse: {
    status?: number
    redirect?: { status: number; url: string }
    json?: unknown
    headers: Record<string, unknown>
  }

  const authorizePath = '/oauth2/authorize'
  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        { provide: LineLoggerService, useValue: createMock<LineLoggerService>() },
        OAuth2ExceptionFilter,
        { provide: OAuth2ClientSubservice, useValue: createMock<OAuth2ClientSubservice>() },
      ],
    }).compile()

    filter = module.get<OAuth2ExceptionFilter>(OAuth2ExceptionFilter)
    logger = module.get(LineLoggerService)
    oauth2ClientSubservice = module.get<OAuth2ClientSubservice>(OAuth2ClientSubservice)

    // Recording response mock — still vi.fn()s (so toHaveBeenCalledWith
    // assertions work), but each call also captures its output into
    // sentResponse for direct value assertions
    sentResponse = { headers: {} }
    mockResponse = createMock<Response>()
    vi.mocked(mockResponse.status).mockImplementation((code: number) => {
      sentResponse.status = code
      return mockResponse
    })
    vi.mocked(mockResponse.json).mockImplementation((body: unknown) => {
      sentResponse.json = body
      return mockResponse
    })
    vi.mocked(mockResponse.redirect).mockImplementation((status: number, url: string) => {
      sentResponse.redirect = { status, url }
    })
    vi.mocked(mockResponse.header).mockImplementation(((name: string, value: string) => {
      sentResponse.headers[name] = value
      return mockResponse
    }) as Response['header'])
    vi.mocked(mockResponse.setHeader).mockImplementation(((name: string, value: string) => {
      sentResponse.headers[name] = value
      return mockResponse
    }) as Response['setHeader'])

    // Mock request object
    mockRequest = {
      path: '',
      method: 'GET',
      originalUrl: authorizePath,
      body: {},
      query: {},
      headers: {},
      ip: '127.0.0.1',
      get: vi.fn<(...args: [string]) => string | undefined>().mockReturnValue('test-user-agent'),
    }

    // Mock ArgumentsHost
    mockArgumentsHost = createMock<ArgumentsHost>({
      switchToHttp: vi.fn().mockReturnValue({
        getResponse: () => mockResponse,
        getRequest: () => mockRequest,
      }),
    })
  })

  it('should be defined', () => {
    expect(filter).toBeDefined()
  })

  /**
   * Authorization Endpoint Error Response
   *
   * RFC 6749 Section 4.1.2.1 - Authorization Code Grant Error Response
   * https://datatracker.ietf.org/doc/html/rfc6749#section-4.1.2.1
   *
   * RFC 9700 - OAuth 2.0 Redirect Status Codes
   * https://datatracker.ietf.org/doc/html/rfc9700
   *
   * Tests the handleAuthorizationError method in oauth2-exception.filter.ts
   */
  describe('catch - Authorization Endpoint Errors (RFC 6749 Section 4.1.2.1)', () => {
    beforeEach(() => {
      mockRequest.path = authorizePath
    })

    it('should redirect to client redirect_uri with error parameters when redirect_uri is valid', () => {
      // RFC 6749 Section 4.1.2.1: Errors with valid redirect_uri MUST redirect
      // https://datatracker.ietf.org/doc/html/rfc6749#section-4.1.2.1
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(true),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)

      mockRequest.query = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/callback',
        state: 'test-state',
      }

      const exception = new HttpException(
        {
          error: OAuth2AuthorizationErrorCode.INVALID_REQUEST,
          error_description: 'Invalid request parameters',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      // RFC 9700: Use 303 See Other for OAuth2 redirects
      // https://datatracker.ietf.org/doc/html/rfc9700#section-2.1
      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('https://example.com/callback')
      )
      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('error=invalid_request')
      )
      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('state=test-state')
      )
    })

    it('should return JSON error when redirect_uri is missing (RFC 6749: prevent open redirector)', () => {
      // RFC 6749 Section 4.1.2.1: MUST NOT redirect without valid redirect_uri
      // https://datatracker.ietf.org/doc/html/rfc6749#section-4.1.2.1
      mockRequest.query = {}

      const exception = new HttpException(
        {
          error: OAuth2AuthorizationErrorCode.INVALID_REQUEST,
          error_description: 'Missing redirect_uri',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).not.toHaveBeenCalled()
      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST)
      expect(mockResponse.json).toHaveBeenCalledWith(
        expectObjectContaining({
          error: OAuth2AuthorizationErrorCode.INVALID_REQUEST,
        })
      )
    })

    it('should return JSON error when redirect_uri is not allowed (RFC 6819: security)', () => {
      // RFC 6819 Section 5.2.3.5: Validate redirect_uri to prevent open redirector
      // https://datatracker.ietf.org/doc/html/rfc6819#section-5.2.3.5
      // "The authorization server SHOULD require all clients to register their
      // 'redirect_uri', and the 'redirect_uri' should be the full URI"
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(false),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)

      mockRequest.query = {
        client_id: 'test-client',
        redirect_uri: 'https://malicious.com/callback',
      }

      const exception = new HttpException(
        {
          error: OAuth2AuthorizationErrorCode.INVALID_REQUEST,
          error_description: 'Invalid redirect_uri',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).not.toHaveBeenCalled()
      expect(mockResponse.json).toHaveBeenCalled()
    })

    it('should preserve state parameter in error redirects (RFC 6749 Section 4.1.2.1)', () => {
      // RFC 6749 Section 4.1.2.1: state is REQUIRED in error response if present in request
      // https://datatracker.ietf.org/doc/html/rfc6749#section-4.1.2.1
      // "If a state parameter was present in the client authorization request,
      // the authorization server MUST return the unmodified state value..."
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(true),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)

      mockRequest.query = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/callback',
        state: 'csrf-token-12345',
      }
      mockRequest.authorizationRequestData = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/callback',
        state: 'csrf-token-12345',
      }

      const exception = new HttpException(
        {
          error: OAuth2AuthorizationErrorCode.ACCESS_DENIED,
          error_description: 'User denied authorization',
        },
        HttpStatus.FORBIDDEN
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('state=csrf-token-12345')
      )
    })

    it('should include error_description in redirect URL', () => {
      // RFC 6749 Section 4.1.2.1 - error_description parameter
      // https://datatracker.ietf.org/doc/html/rfc6749#section-4.1.2.1
      //
      // error_description
      //          OPTIONAL.  Human-readable ASCII [USASCII] text providing
      //          additional information, used to assist the client developer in
      //          understanding the error that occurred.
      //          Values for the "error_description" parameter MUST NOT include
      //          characters outside the set %x20-21 / %x23-5B / %x5D-7E.
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(true),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)

      mockRequest.query = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/callback',
      }

      const exception = new HttpException(
        {
          error: OAuth2AuthorizationErrorCode.INVALID_SCOPE,
          error_description: 'The requested scope is invalid',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('error_description=The+requested+scope+is+invalid')
      )
    })

    it('should handle OAuth2Exception with metadata', () => {
      // CUSTOM PROXY DETAIL: OAuth2Exception can carry internal metadata
      // that is logged but never sent to the client (see oauth2.exception.ts)
      // This allows separation of public error messages from internal diagnostics
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(true),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)

      mockRequest.query = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/callback',
      }

      const exception = new OAuth2Exception(
        {
          error: OAuth2AuthorizationErrorCode.SERVER_ERROR,
          error_description: 'Internal server error',
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
        {
          consoleMessage: 'Database connection failed',
          alert: 1,
          metadata: { errorCode: 'DB_001' },
        }
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('error=server_error')
      )
      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('error_description=Internal+server+error')
      )

      // Internal metadata (consoleMessage, metadata) must never leak to the
      // client through any response channel
      const responseOutput = JSON.stringify(sentResponse)
      expect(responseOutput).not.toContain('Database')
      expect(responseOutput).not.toContain('DB_001')
    })

    it('should return the error redirect URL as JSON for /oauth2/continue (XHR cannot follow it), using the stored redirect_uri', () => {
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(true),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)

      mockRequest.path = '/oauth2/continue'
      mockRequest.authorizationRequestData = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/stored-callback',
        state: 'stored-state',
      }

      const exception = new HttpException(
        {
          error: OAuth2AuthorizationErrorCode.ACCESS_DENIED,
          error_description: 'Access denied',
        },
        HttpStatus.FORBIDDEN
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).not.toHaveBeenCalled()
      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST)
      const body = sentResponse.json as { error: string; redirectUrl: string }
      expect(body.error).toBe(OAuth2AuthorizationErrorCode.ACCESS_DENIED)
      const redirectUrl = new URL(body.redirectUrl)
      expect(`${redirectUrl.origin}${redirectUrl.pathname}`).toBe(
        'https://example.com/stored-callback'
      )
      expect(redirectUrl.searchParams.get('error')).toBe('access_denied')
      expect(redirectUrl.searchParams.get('state')).toBe('stored-state')
    })

    it('should redirect with 303 to the stored redirect_uri for other authorization endpoints', () => {
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(true),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)

      mockRequest.path = '/oauth2/authorize'
      mockRequest.authorizationRequestData = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/stored-callback',
        state: 'stored-state',
      }

      filter.catch(
        new HttpException(
          { error: OAuth2AuthorizationErrorCode.ACCESS_DENIED, error_description: 'Access denied' },
          HttpStatus.FORBIDDEN
        ),
        mockArgumentsHost
      )

      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('https://example.com/stored-callback')
      )
    })
  })

  /**
   * Token Endpoint Error Response
   *
   * RFC 6749 Section 5.2 - Token Endpoint Error Response
   * https://datatracker.ietf.org/doc/html/rfc6749#section-5.2
   *
   * RFC 6750 Section 3 - The WWW-Authenticate Response Header Field
   * https://datatracker.ietf.org/doc/html/rfc6750#section-3
   *
   * Tests the handleTokenError method in oauth2-exception.filter.ts
   */
  describe('catch - Token Endpoint Errors (RFC 6749 Section 5.2)', () => {
    beforeEach(() => {
      mockRequest.path = '/oauth2/token'
      mockRequest.method = 'POST'
    })

    it('should return 400 Bad Request for token errors (RFC 6749 Section 5.2)', () => {
      // RFC 6749 Section 5.2: Token endpoint returns HTTP 400
      // https://datatracker.ietf.org/doc/html/rfc6749#section-5.2
      // "The authorization server responds with an HTTP 400 (Bad Request) status code"
      const exception = new HttpException(
        {
          error: OAuth2TokenErrorCode.INVALID_GRANT,
          error_description: 'Invalid authorization code',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST)
      expect(mockResponse.header).toHaveBeenCalledWith(
        'Content-Type',
        'application/json;charset=UTF-8'
      )
      expect(mockResponse.json).toHaveBeenCalledWith(
        expectObjectContaining({
          error: OAuth2TokenErrorCode.INVALID_GRANT,
          error_description: 'Invalid authorization code',
        })
      )
    })

    it('should return 401 Unauthorized for invalid_client errors (RFC 6749 Section 5.2)', () => {
      // RFC 6749 Section 5.2: invalid_client error code
      // https://datatracker.ietf.org/doc/html/rfc6749#section-5.2
      //
      const exception = new HttpException(
        {
          error: OAuth2TokenErrorCode.INVALID_CLIENT,
          error_description: 'Client authentication failed',
        },
        HttpStatus.UNAUTHORIZED
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.UNAUTHORIZED)
      expect(mockResponse.json).toHaveBeenCalledWith(
        expectObjectContaining({
          error: OAuth2TokenErrorCode.INVALID_CLIENT,
        })
      )
    })

    it('should include WWW-Authenticate header for invalid_client (RFC 6750 Section 3)', () => {
      // RFC 6750 Section 3: Include WWW-Authenticate for authentication failures
      // https://datatracker.ietf.org/doc/html/rfc6750#section-3
      // "If the request lacks any authentication information... the resource server
      // SHOULD include the HTTP 'WWW-Authenticate' response header field"
      const exception = new HttpException(
        {
          error: OAuth2TokenErrorCode.INVALID_CLIENT,
          error_description: 'Client authentication failed',
        },
        HttpStatus.UNAUTHORIZED
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'WWW-Authenticate',
        'Basic realm="OAuth2 Token Endpoint"'
      )
    })

    it('should not include state parameter in token error responses', () => {
      // RFC 6749 Section 5.2: Token endpoint error responses do not include state parameter

      // A state is deliberately present in both the request and the exception
      // body — the filter must strip it from the token error response.
      mockRequest.body = { grant_type: 'authorization_code', state: 'should-not-leak' }
      mockRequest.query = { state: 'should-not-leak' }

      const exception = new HttpException(
        {
          error: OAuth2TokenErrorCode.INVALID_REQUEST,
          error_description: 'Missing required parameter',
          state: 'should-not-leak',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.not.objectContaining({
          state: expectAny<string>(String),
        })
      )
      // The state value must not appear in any response channel at all
      expect(JSON.stringify(sentResponse)).not.toContain('should-not-leak')
    })

    it('should handle unsupported_grant_type error', () => {
      const exception = new HttpException(
        {
          error: OAuth2TokenErrorCode.UNSUPPORTED_GRANT_TYPE,
          error_description: 'Grant type not supported',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST)
      expect(mockResponse.json).toHaveBeenCalledWith(
        expectObjectContaining({
          error: OAuth2TokenErrorCode.UNSUPPORTED_GRANT_TYPE,
        })
      )
    })

    it('should handle invalid_scope error', () => {
      const exception = new HttpException(
        {
          error: OAuth2TokenErrorCode.INVALID_SCOPE,
          error_description: 'The requested scope is invalid',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.json).toHaveBeenCalledWith(
        expectObjectContaining({
          error: OAuth2TokenErrorCode.INVALID_SCOPE,
        })
      )
    })

    it('should set correct Content-Type header (RFC 6749 Section 5.2)', () => {
      // RFC 6749: Token errors use application/json
      const exception = new HttpException(
        {
          error: OAuth2TokenErrorCode.INVALID_REQUEST,
          error_description: 'Invalid request',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.header).toHaveBeenCalledWith(
        'Content-Type',
        'application/json;charset=UTF-8'
      )
    })
  })

  /**
   * Error Code Mapping for Authorization Endpoint
   *
   * RFC 6749 Section 4.1.2.1 defines standard error codes:
   * https://datatracker.ietf.org/doc/html/rfc6749#section-4.1.2.1
   * - invalid_request
   * - unauthorized_client
   * - access_denied
   * - unsupported_response_type
   * - invalid_scope
   * - server_error
   * - temporarily_unavailable
   *
   * Tests the mapStatusToAuthorizationError method in oauth2-exception.filter.ts
   */
  describe('Error Code Mapping (RFC 6749 Compliance)', () => {
    beforeEach(() => {
      mockRequest.path = authorizePath
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(true),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)
      mockRequest.query = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/callback',
      }
    })

    it('should map 400 Bad Request to invalid_request for authorization endpoint', () => {
      // RFC 6749 Section 4.1.2.1: invalid_request for malformed or missing parameters
      const exception = new HttpException('Bad request', HttpStatus.BAD_REQUEST)

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('error=invalid_request')
      )
    })

    it('should map 401/403 to access_denied for authorization endpoint', () => {
      // RFC 6749 Section 4.1.2.1: access_denied when resource owner denies the request
      const exception = new HttpException('Forbidden', HttpStatus.FORBIDDEN)

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('error=access_denied')
      )
    })

    it('should map 500 to server_error for authorization endpoint', () => {
      // RFC 6749 Section 4.1.2.1: server_error for unexpected conditions
      const exception = new HttpException('Server error', HttpStatus.INTERNAL_SERVER_ERROR)

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('error=server_error')
      )
    })

    it('should map 504 Gateway Timeout to temporarily_unavailable', () => {
      // RFC 6749 Section 4.1.2.1: temporarily_unavailable for temporary overload/maintenance
      const exception = new HttpException('Gateway timeout', HttpStatus.GATEWAY_TIMEOUT)

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('error=temporarily_unavailable')
      )
    })
  })

  /**
   * Error Code Mapping for Token Endpoint
   *
   * RFC 6749 Section 5.2 defines standard token error codes:
   * https://datatracker.ietf.org/doc/html/rfc6749#section-5.2
   * - invalid_request
   * - invalid_client
   * - invalid_grant
   * - unauthorized_client
   * - unsupported_grant_type
   * - invalid_scope
   *
   * Tests the mapStatusToTokenError method in oauth2-exception.filter.ts
   */
  describe('Token Error Code Mapping', () => {
    beforeEach(() => {
      mockRequest.path = '/oauth2/token'
      mockRequest.method = 'POST'
    })

    it('should map 400 to invalid_request for token endpoint', () => {
      // RFC 6749 Section 5.2: invalid_request for malformed token requests
      const exception = new HttpException('Bad request', HttpStatus.BAD_REQUEST)

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.json).toHaveBeenCalledWith(
        expectObjectContaining({
          error: OAuth2TokenErrorCode.INVALID_REQUEST,
        })
      )
    })

    it('should map 401 to invalid_client for token endpoint', () => {
      // RFC 6749 Section 5.2: invalid_client for failed client authentication
      const exception = new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED)

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.json).toHaveBeenCalledWith(
        expectObjectContaining({
          error: OAuth2TokenErrorCode.INVALID_CLIENT,
        })
      )
    })

    it('should map 403 to unauthorized_client for token endpoint', () => {
      // RFC 6749 Section 5.2: unauthorized_client for clients not authorized to use this grant type
      const exception = new HttpException('Forbidden', HttpStatus.FORBIDDEN)

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.json).toHaveBeenCalledWith(
        expectObjectContaining({
          error: OAuth2TokenErrorCode.UNAUTHORIZED_CLIENT,
        })
      )
    })
  })

  describe('Error Response Validation', () => {
    beforeEach(() => {
      mockRequest.path = '/oauth2/token'
    })

    it('should handle string error messages', () => {
      const exception = new HttpException('Simple error message', HttpStatus.BAD_REQUEST)

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.json).toHaveBeenCalledWith(
        expectObjectContaining({
          error: OAuth2TokenErrorCode.INVALID_REQUEST,
          error_description: 'Simple error message',
        })
      )
    })

    it('should handle object error messages with message property', () => {
      const exception = new HttpException(
        { message: 'Detailed error message' },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.json).toHaveBeenCalledWith(
        expectObjectContaining({
          error_description: 'Detailed error message',
        })
      )
    })

    it('should validate and use properly formatted OAuth2 errors', () => {
      const exception = new HttpException(
        {
          error: OAuth2TokenErrorCode.INVALID_GRANT,
          error_description: 'Authorization code is invalid',
          error_uri: 'https://docs.example.com/errors/invalid_grant',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.json).toHaveBeenCalledWith(
        expectObjectContaining({
          error: OAuth2TokenErrorCode.INVALID_GRANT,
          error_description: 'Authorization code is invalid',
          error_uri: 'https://docs.example.com/errors/invalid_grant',
        })
      )
    })

    it('should fallback to valid error when validation fails', () => {
      mockRequest.path = '/oauth2/token'
      // Malformed error object
      const exception = new HttpException({ invalid: 'structure' }, HttpStatus.BAD_REQUEST)

      filter.catch(exception, mockArgumentsHost)

      // Should still return a valid OAuth2 error even with malformed input
      // The filter normalizes errors to ensure RFC compliance
      const response = sentResponse.json as Record<string, unknown>

      expect(response).toMatchObject({
        error: expectAny<string>(String),
        error_description: expectAny<string>(String),
      })

      // Error code must be one of the valid OAuth2TokenErrorCode values from RFC 6749 Section 5.2
      // https://datatracker.ietf.org/doc/html/rfc6749#section-5.2
      expect(Object.values(OAuth2TokenErrorCode)).toContain(response.error)
    })
  })

  describe('URL Building', () => {
    it('should correctly encode error parameters in redirect URL', () => {
      // RFC 6749 Section 4.1.2.1 requires error parameters in query string
      // https://datatracker.ietf.org/doc/html/rfc6749#section-4.1.2.1
      // Parameters must be properly URL-encoded per RFC 3986
      // https://datatracker.ietf.org/doc/html/rfc3986#section-2.1
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(true),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)

      mockRequest.path = authorizePath
      mockRequest.query = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/callback',
      }

      const exception = new HttpException(
        {
          error: OAuth2AuthorizationErrorCode.INVALID_REQUEST,
          error_description: 'The request contains special characters: &=?',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      const redirectUrl = sentResponse.redirect?.url ?? ''
      expect(redirectUrl).toContain('error=invalid_request')
      expect(redirectUrl).toContain(
        'error_description=The+request+contains+special+characters%3A+%26%3D%3F'
      )
      expect(new URL(redirectUrl).searchParams.get('error_description')).toBe(
        'The request contains special characters: &=?'
      )
    })

    it('should preserve existing query parameters in redirect_uri', () => {
      // RFC 6749 Section 4.1.2.1 - Appending to redirect_uri
      // https://datatracker.ietf.org/doc/html/rfc6749#section-4.1.2.1
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(true),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)

      mockRequest.path = authorizePath
      mockRequest.query = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/callback?existing=param',
      }

      const exception = new HttpException(
        {
          error: OAuth2AuthorizationErrorCode.ACCESS_DENIED,
          error_description: 'Access denied',
        },
        HttpStatus.FORBIDDEN
      )

      filter.catch(exception, mockArgumentsHost)

      const redirectUrl = sentResponse.redirect?.url
      expect(redirectUrl).toContain('existing=param')
      expect(redirectUrl).toContain('error=access_denied')
    })
  })

  /**
   * Security Considerations - Open Redirector Prevention
   *
   * RFC 6819 Section 5.2.3.5 - Redirect URI Validation
   * https://datatracker.ietf.org/doc/html/rfc6819#section-5.2.3.5
   *
   * "The authorization server SHOULD require all clients to register their
   * 'redirect_uri', and the 'redirect_uri' should be the full URI as defined in
   * [RFC3986] Section 4.3"
   *
   * Also related to Section 4.1.5 - Open Redirectors:
   * https://datatracker.ietf.org/doc/html/rfc6819#section-4.1.5
   *
   * Tests the extractRedirectUriAndStateFromQuery method's security validation
   * in oauth2-exception.filter.ts (lines 113-139)
   */
  describe('Security Considerations (RFC 6819)', () => {
    it('should not redirect to unvalidated redirect_uri (open redirector prevention)', () => {
      // RFC 6819 Section 5.2.3.5: Require registration and validation of redirect URIs
      // https://datatracker.ietf.org/doc/html/rfc6819#section-5.2.3.5
      mockRequest.path = authorizePath
      mockRequest.query = {
        client_id: 'unknown-client',
        redirect_uri: 'https://attacker.com/steal-codes',
      }

      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(undefined)

      const exception = new HttpException(
        {
          error: OAuth2AuthorizationErrorCode.INVALID_REQUEST,
          error_description: 'Invalid client',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).not.toHaveBeenCalled()
      expect(mockResponse.json).toHaveBeenCalled()
    })
  })

  /**
   * CUSTOM PROXY DETAIL: Internal Endpoints (/store and /info)
   *
   * These are custom endpoints for the "token staging" bridge pattern of our Cognito
   * OAuth2 proxy, described in sequence-diagram.md (lines 73-84).
   *
   * /store - Stores tokens temporarily after user authentication
   * /info - Returns client information for display on frontend
   *
   * Implementation: handleInternalError method in oauth2-exception.filter.ts (lines 88-112)
   * These endpoints return JSON errors (not redirects) to the frontend.
   * Not part of any RFC; they exist only inside our proxy boundary.
   */
  describe('Custom Proxy Detail - Internal Endpoints', () => {
    describe('handleInternalError - /store endpoint', () => {
      it('should handle errors on /store endpoint with JSON response', () => {
        mockRequest.path = '/oauth2/store'
        mockRequest.method = 'POST'
        mockRequest.body = { authRequestId: 'test-id', refreshToken: 'test-token' }
        mockRequest.authorizationRequestData = {
          client_id: 'test-client',
          redirect_uri: 'https://example.com/callback',
        }

        const exception = new HttpException(
          {
            error: OAuth2AuthorizationErrorCode.SERVER_ERROR,
            error_description: 'Database error',
          },
          HttpStatus.INTERNAL_SERVER_ERROR
        )

        filter.catch(exception, mockArgumentsHost)

        expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR)
        expect(mockResponse.json).toHaveBeenCalledWith(
          expectObjectContaining({
            error: OAuth2AuthorizationErrorCode.SERVER_ERROR,
            error_description: 'Database error',
          })
        )
        expect(mockResponse.redirect).not.toHaveBeenCalled()
      })

      it('should log authorizationRequestData in error logs for /store', () => {
        mockRequest.path = '/oauth2/store'
        mockRequest.method = 'POST'
        mockRequest.authorizationRequestData = {
          client_id: 'test-client',
          redirect_uri: 'https://example.com/callback',
        }

        const exception = new HttpException('Store failed', HttpStatus.BAD_REQUEST)
        const loggerSpy = vi.mocked(logger.error)

        filter.catch(exception, mockArgumentsHost)

        expect(loggerSpy).toHaveBeenCalledWith(
          expectObjectContaining({
            method: 'POST',
            authRequestData: expectObjectContaining({
              client_id: 'test-client',
            }),
          })
        )
      })
    })

    describe('handleInternalError - /info endpoint', () => {
      it('should handle errors on /info endpoint with JSON response', () => {
        mockRequest.path = '/oauth2/info'
        mockRequest.method = 'GET'
        mockRequest.query = { authRequestId: 'test-id' }

        const exception = new HttpException(
          {
            error: OAuth2AuthorizationErrorCode.INVALID_REQUEST,
            error_description: 'Client not found',
          },
          HttpStatus.BAD_REQUEST
        )

        filter.catch(exception, mockArgumentsHost)

        expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST)
        expect(mockResponse.json).toHaveBeenCalledWith(
          expectObjectContaining({
            error: OAuth2AuthorizationErrorCode.INVALID_REQUEST,
          })
        )
      })

      it('should handle /info endpoint without authorizationRequestData', () => {
        mockRequest.path = '/oauth2/info'
        delete mockRequest.authorizationRequestData

        const exception = new HttpException('Info not found', HttpStatus.NOT_FOUND)
        const loggerSpy = vi.mocked(logger.error)

        filter.catch(exception, mockArgumentsHost)

        expect(loggerSpy).toHaveBeenCalledWith(
          expectObjectContaining({
            authRequestData: '<NO REQUEST>',
          })
        )
      })
    })
  })

  /**
   * CUSTOM PROXY DETAIL: extractRedirectUriAndStateFromQuery Method
   *
   * Custom helper method that extracts and validates redirect_uri from query parameters
   * when the authorization request data is not available in the request object.
   *
   * Implementation: oauth2-exception.filter.ts (lines 113-139)
   *
   * Although the helper itself is custom, the validation it performs maps directly to
   * RFC 6749 Section 4.1.2.1 (verify the redirect URI is registered before redirecting
   * with an error) and RFC 6819 Section 4.4.1.7 (open redirector mitigation).
   *
   * Used as fallback when authorizationRequestData is not attached to request
   * (typically early in authorization flow or on validation errors).
   */
  describe('Custom Proxy Detail - extractRedirectUriAndStateFromQuery', () => {
    it('should extract redirect_uri and state from query when valid client', () => {
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(true),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)

      mockRequest.path = authorizePath
      mockRequest.query = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/callback',
        state: 'test-state',
      }

      const exception = new HttpException(
        {
          error: OAuth2AuthorizationErrorCode.INVALID_REQUEST,
          error_description: 'Test error',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('state=test-state')
      )
      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('https://example.com/callback')
      )
    })

    it('should return undefined redirect_uri when client_id is missing', () => {
      mockRequest.path = authorizePath
      mockRequest.query = {
        redirect_uri: 'https://example.com/callback',
        // Missing client_id
      }

      const exception = new HttpException('Error', HttpStatus.BAD_REQUEST)

      filter.catch(exception, mockArgumentsHost)

      // Should not redirect, should return JSON
      expect(mockResponse.redirect).not.toHaveBeenCalled()
      expect(mockResponse.json).toHaveBeenCalled()
    })

    it('should return undefined redirect_uri when redirect_uri is missing from query', () => {
      mockRequest.path = authorizePath
      mockRequest.query = {
        client_id: 'test-client',
        // Missing redirect_uri
      }

      const exception = new HttpException('Error', HttpStatus.BAD_REQUEST)

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).not.toHaveBeenCalled()
      expect(mockResponse.json).toHaveBeenCalled()
    })

    it('should return undefined redirect_uri when client is not found', () => {
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(undefined)

      mockRequest.path = authorizePath
      mockRequest.query = {
        client_id: 'unknown-client',
        redirect_uri: 'https://example.com/callback',
      }

      const exception = new HttpException('Error', HttpStatus.BAD_REQUEST)

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).not.toHaveBeenCalled()
    })

    it('should extract state from query when present', () => {
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(true),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)

      mockRequest.path = authorizePath
      mockRequest.query = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/callback',
        state: 'query-state-123',
      }

      const exception = new HttpException('Error', HttpStatus.BAD_REQUEST)

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('state=query-state-123')
      )
    })

    it('should handle non-string values in query parameters', () => {
      mockRequest.path = authorizePath
      mockRequest.query = {
        client_id: ['array-value'],
        redirect_uri: 'https://example.com/callback',
      }

      const exception = new HttpException('Error', HttpStatus.BAD_REQUEST)

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.redirect).not.toHaveBeenCalled()
      expect(mockResponse.json).toHaveBeenCalled()
    })
  })

  /**
   * CUSTOM PROXY DETAIL: State Mismatch Detection and Warning
   *
   * Internal sanity check inside our proxy: detects when an error response carries
   * a different state than the original request — a sign of a bug in our own error
   * handling code. The behavior we enforce (always echo back the original state
   * unchanged) IS required by RFC 6749 Section 4.1.2.1; the warning is just our
   * own diagnostic on top.
   *
   * Implementation: oauth2-exception.filter.ts (lines 173-181 in handleAuthorizationError)
   */
  describe('Custom Proxy Detail - State Mismatch Warning', () => {
    it('should warn when error response state differs from request state', () => {
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(true),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)

      mockRequest.path = authorizePath
      mockRequest.query = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/callback',
        state: 'correct-state',
      }
      mockRequest.authorizationRequestData = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/callback',
        state: 'correct-state',
      }

      const loggerWarnSpy = vi.mocked(logger.warn)

      const exception = new HttpException(
        {
          error: OAuth2AuthorizationErrorCode.INVALID_REQUEST,
          error_description: 'Test',
          state: 'wrong-state', // Different state in error response
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      // Should warn about state mismatch
      expect(loggerWarnSpy).toHaveBeenCalled()

      // Should still use original state in redirect
      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('state=correct-state')
      )
    })

    it('should not warn when error response state matches request state', () => {
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(true),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)

      mockRequest.path = authorizePath
      mockRequest.query = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/callback',
        state: 'matching-state',
      }
      mockRequest.authorizationRequestData = {
        state: 'matching-state',
      }

      const loggerWarnSpy = vi.mocked(logger.warn)

      const exception = new HttpException(
        {
          error: OAuth2AuthorizationErrorCode.INVALID_REQUEST,
          error_description: 'Test',
          state: 'matching-state',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      // Should not warn
      expect(loggerWarnSpy).not.toHaveBeenCalled()
    })

    it('should not warn when error response has no state', () => {
      // RFC 6749 Section 4.1.2.1 requires the state in the error response *sent
      // to the client* when it was present in the request — and the filter
      // guarantees that by always overwriting errorResponse.state with the
      // original request state (see handleAuthorizationError). Internal
      // exceptions are therefore not expected to carry a state at all; the
      // mismatch warning exists only for exceptions that explicitly carry a
      // *conflicting* state, which signals a bug in our error construction.
      // An absent state is the normal case, not a mismatch — so no warning.
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(true),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)

      mockRequest.path = authorizePath
      mockRequest.query = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/callback',
        state: 'original-state',
      }
      mockRequest.authorizationRequestData = {
        state: 'original-state',
      }

      const loggerWarnSpy = vi.mocked(logger.warn)

      const exception = new HttpException(
        {
          error: OAuth2AuthorizationErrorCode.INVALID_REQUEST,
          error_description: 'Test',
          // No state in error response
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(loggerWarnSpy).not.toHaveBeenCalled()

      // RFC 6749 Section 4.1.2.1: the redirect must still carry the original
      // request state even though the exception itself had none
      expect(mockResponse.redirect).toHaveBeenCalledWith(
        HttpStatus.SEE_OTHER,
        expectStringContaining('state=original-state')
      )
    })
  })

  /**
   * CUSTOM PROXY DETAIL: Unhandled OAuth2 Endpoint Fallback
   *
   * Safety mechanism inside our proxy for catching errors on unknown OAuth2
   * endpoints not explicitly handled by the filter. Not part of any RFC — it
   * exists to prevent silent failures if new endpoints are added without a handler.
   *
   * Implementation: oauth2-exception.filter.ts (lines 58-77 - else branch in catch method)
   *
   * Known endpoints handled:
   * - /oauth2/authorize, /oauth2/continue (handleAuthorizationError)
   * - /oauth2/token (handleTokenError)
   * - /oauth2/store, /oauth2/info (handleInternalError)
   */
  describe('Custom Proxy Detail - Unhandled OAuth2 Endpoint', () => {
    it('should handle unknown OAuth2 endpoint paths with alert', () => {
      mockRequest.path = '/oauth2/unknown-endpoint'
      mockRequest.method = 'POST'

      // Capture the logged object instead of reading it back from mock.calls
      let loggedObject: object | undefined
      const loggerSpy = vi.mocked(logger.error).mockImplementation((logObject) => {
        loggedObject = logObject as object
      })

      const exception = new HttpException('Unhandled endpoint', HttpStatus.NOT_FOUND)

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.NOT_FOUND)
      expect(mockResponse.json).toHaveBeenCalled()

      // Alert is in logObject but gets overridden by undefined metadata.alert
      // The important thing is the log includes the warning message
      expect(loggerSpy).toHaveBeenCalledWith(
        expectObjectContaining({
          message: 'OAuth2 endpoint error - ENDPOINT ERRORS NOT HANDLED!!!.',
        })
      )

      // Verify the alert field exists (even if undefined from metadata merge).
      // Plain equality (toEqual, toHaveBeenCalledWith with an object literal)
      // treats an undefined value the same as an absent key, so check the
      // captured object with toHaveProperty instead.
      expect(loggedObject).toHaveProperty('alert')
    })

    it('should return string error as-is for unhandled endpoints', () => {
      mockRequest.path = '/oauth2/unsupported'

      const exception = new HttpException('String error message', HttpStatus.BAD_REQUEST)

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.json).toHaveBeenCalledWith({ message: 'String error message' })
    })

    it('should return object error as-is for unhandled endpoints', () => {
      mockRequest.path = '/oauth2/unsupported'

      const exception = new HttpException(
        { custom: 'error', details: 'info' },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.json).toHaveBeenCalledWith({ custom: 'error', details: 'info' })
    })
  })

  /**
   * CUSTOM PROXY DETAIL: OAuth2Exception Metadata and Logging
   *
   * Custom OAuth2Exception class that carries metadata separate from client-visible errors.
   * The motivation aligns with RFC 6749 Section 5.2 ("error_description... MUST NOT include
   * characters outside the set %x20-21 / %x23-5B / %x5D-7E") and RFC 6819 Section 5.6
   * (don't leak internal diagnostics to clients) — but the OAuth2Exception class itself,
   * its metadata fields, and the logging structure are all internal to our proxy.
   *
   * Implementation:
   * - OAuth2Exception class: oauth2.exception.ts (lines 16-27)
   * - Metadata extraction: oauth2-exception.filter.ts (lines 44-46, 79-85)
   */
  describe('Custom Proxy Detail - Logging and Metadata', () => {
    it('should log OAuth2Exception metadata separately from error response', () => {
      const mockClient = createMock<OAuth2Client>({
        isRedirectUriAllowed: vi.fn().mockReturnValue(true),
      })
      vi.mocked(oauth2ClientSubservice.findClientById).mockReturnValue(mockClient)

      mockRequest.path = authorizePath
      mockRequest.query = {
        client_id: 'test-client',
        redirect_uri: 'https://example.com/callback',
      }

      const loggerSpy = vi.mocked(logger.error)

      const exception = new OAuth2Exception(
        {
          error: OAuth2AuthorizationErrorCode.SERVER_ERROR,
          error_description: 'Public error message',
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
        {
          consoleMessage: 'Internal diagnostic: DB connection pool exhausted',
          alert: 1,
          metadata: {
            dbHost: 'db.example.com',
            connectionCount: 100,
          },
        }
      )

      filter.catch(exception, mockArgumentsHost)

      // Metadata should be logged but not sent to client
      expect(loggerSpy).toHaveBeenCalledWith(
        expectObjectContaining({
          consoleMessage: 'Internal diagnostic: DB connection pool exhausted',
          alert: 1,
          dbHost: 'db.example.com',
          connectionCount: 100,
        })
      )

      // No response channel (redirect, json, headers) may contain metadata
      // keys, values, or the console message
      const responseOutput = JSON.stringify(sentResponse)
      expect(responseOutput).not.toContain('dbHost')
      expect(responseOutput).not.toContain('connectionCount')
      expect(responseOutput).not.toContain('db.example.com')
      expect(responseOutput).not.toContain('diagnostic')
      expect(responseOutput).not.toContain('exhausted')

      const redirectUrl = sentResponse.redirect?.url
      expect(redirectUrl).toContain('error=server_error')
      expect(redirectUrl).toContain('error_description=Public+error+message')
    })

    it('should log request details including IP, user agent, and body', () => {
      mockRequest.path = '/oauth2/token'
      mockRequest.ip = '127.0.0.2'
      mockRequest.body = { grant_type: 'authorization_code', code: 'secret-code' }
      mockRequest.get.mockReturnValue('Mozilla/5.0')

      const loggerSpy = vi.mocked(logger.error)

      const exception = new HttpException('Token error', HttpStatus.BAD_REQUEST)

      filter.catch(exception, mockArgumentsHost)

      expect(loggerSpy).toHaveBeenCalledWith(
        expectObjectContaining({
          ip: '127.0.0.2',
          userAgent: 'Mozilla/5.0',
          requestBody: expectObjectContaining({
            grantType: 'authorization_code',
            hasCode: true,
          }),
        })
      )
    })

    it('should handle missing IP as <NO IP>', () => {
      mockRequest.path = '/oauth2/token'
      mockRequest.ip = undefined

      const loggerSpy = vi.mocked(logger.error)

      const exception = new HttpException('Error', HttpStatus.BAD_REQUEST)

      filter.catch(exception, mockArgumentsHost)

      expect(loggerSpy).toHaveBeenCalledWith(
        expectObjectContaining({
          ip: '<NO IP>',
        })
      )
    })

    it('should merge OAuth2Exception metadata with log object', () => {
      mockRequest.path = '/oauth2/token'

      const loggerSpy = vi.mocked(logger.error)

      const exception = new OAuth2Exception(
        {
          error: OAuth2TokenErrorCode.INVALID_GRANT,
          error_description: 'Invalid code',
        },
        HttpStatus.BAD_REQUEST,
        {
          consoleMessage: 'Code expired 5 minutes ago',
          alert: 0,
          metadata: {
            codeId: 'abc123',
            expiryTime: '2026-03-12T14:00:00Z',
          },
        }
      )

      filter.catch(exception, mockArgumentsHost)

      expect(loggerSpy).toHaveBeenCalledWith(
        expectObjectContaining({
          consoleMessage: 'Code expired 5 minutes ago',
          alert: 0,
          codeId: 'abc123',
          expiryTime: '2026-03-12T14:00:00Z',
        })
      )
    })

    it('should handle regular HttpException without metadata', () => {
      mockRequest.path = '/oauth2/token'

      const loggerSpy = vi.mocked(logger.error)

      const exception = new HttpException('Regular error', HttpStatus.BAD_REQUEST)

      filter.catch(exception, mockArgumentsHost)

      // Should log with undefined metadata fields
      expect(loggerSpy).toHaveBeenCalledWith(
        expectObjectContaining({
          consoleMessage: undefined,
          alert: undefined,
        })
      )
    })
  })

  /**
   * CUSTOM PROXY DETAIL: Error Message Extraction Logic
   *
   * Flexible error message handling that normalizes various error formats coming from
   * inside our proxy (validation pipes, NestJS HttpExceptions, OAuth2Exception) into
   * RFC-conformant OAuth2 error responses (RFC 6749 Section 5.2 / Section 4.1.2.1).
   *
   * The output shape (`error`, `error_description`) is RFC-defined; the multi-format
   * input handling is custom to bridge NestJS exception conventions to that shape.
   *
   * Implementation:
   * - extractOAuth2TokenError: oauth2-exception.filter.ts (lines 237-267)
   * - extractOAuth2AuthorizationError: oauth2-exception.filter.ts (lines 206-235)
   */
  describe('Custom Proxy Detail - Error Message Extraction', () => {
    it('should extract error_description from object if present', () => {
      mockRequest.path = '/oauth2/token'

      const exception = new HttpException(
        {
          error_description: 'Custom error description',
          someOtherField: 'value',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.json).toHaveBeenCalledWith(
        expectObjectContaining({
          error_description: 'Custom error description',
        })
      )
    })

    it('should prefer message over error_description', () => {
      mockRequest.path = '/oauth2/token'

      const exception = new HttpException(
        {
          message: 'Primary message',
          error_description: 'Secondary description',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.json).toHaveBeenCalledWith(
        expectObjectContaining({
          error_description: 'Primary message',
        })
      )
    })

    it('should use fallback when no message or error_description', () => {
      mockRequest.path = '/oauth2/token'

      const exception = new HttpException(
        {
          someField: 'value',
        },
        HttpStatus.BAD_REQUEST
      )

      filter.catch(exception, mockArgumentsHost)

      expect(mockResponse.json).toHaveBeenCalledWith(
        expectObjectContaining({
          error_description: 'An error occurred',
        })
      )
    })
  })
})
