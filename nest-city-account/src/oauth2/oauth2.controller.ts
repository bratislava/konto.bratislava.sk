import { LineLoggerService } from '@bratislava/log-nest'
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
  UseFilters,
  UseGuards,
  UsePipes,
} from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiBody,
  ApiExtraModels,
  ApiOperation,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger'
import { Request, Response } from 'express'

import { CognitoGuard } from '../auth/guards/cognito.guard'
import { User } from '../utils/decorators/request.decorator'
import { HttpsGuard } from '../utils/guards/https.guard'
import { OAuth2AuthorizationErrorDto, OAuth2TokenErrorDto } from './dtos/errors.oauth2.dto'
import {
  AuthorizationRequestDto,
  ClientInfoRequestDto,
  ContinueRequestDto,
  RefreshTokenRequestDto,
  StoreTokensRequestDto,
  TokenRequestDto,
  TokenRequestUnion,
} from './dtos/requests.oauth2.dto'
import {
  ClientInfoResponseDto,
  ContinueResponseDto,
  TokenResponseDto,
} from './dtos/responses.oauth2.dto'
import { OAuth2ExceptionFilter } from './filters/oauth2-exception.filter'
import {
  AuthRequestIdGuard,
  RequestWithValidatedAuthorizationData,
} from './guards/auth-request-id.guard'
import { AuthorizationRequestGuard } from './guards/authorization-request.guard'
import { RequestWithClientCredentials, TokenRequestGuard } from './guards/token-request.guard'
import { OAuth2Service } from './oauth2.service'
import { TokenRequestValidationPipe } from './pipes/token-request-validation.pipe'

@ApiTags('OAuth2')
@Controller('oauth2')
@UseGuards(HttpsGuard)
@UseFilters(OAuth2ExceptionFilter)
export class OAuth2Controller {
  constructor(
    private readonly oauth2Service: OAuth2Service,
    private readonly logger: LineLoggerService
  ) {}

  @Get('authorize')
  @UseGuards(AuthorizationRequestGuard)
  @ApiOperation({
    summary: 'OAuth2 Authorization Endpoint',
    description:
      'Initiate OAuth2 authorization flow with PKCE (RFC 7636). Redirects to frontend for user authentication (HTTP 303 See Other).',
  })
  @ApiResponse({
    status: 303,
    description: 'Redirects to frontend for user authentication',
  })
  @ApiResponse({
    status: 303,
    description:
      'Redirects to client redirect_uri with OAuth2 error parameters (error, error_description, error_uri, state) if authorization fails with valid redirect_uri (RFC 6749 Section 4.1.2.1)',
  })
  @ApiResponse({
    status: 400,
    description:
      'Returns OAuth2 error as JSON if authorization fails without valid redirect_uri to prevent open redirector vulnerability (RFC 6749 Section 4.1.2.1)',
    type: OAuth2AuthorizationErrorDto,
  })
  async authorize(@Query() query: AuthorizationRequestDto, @Res() res: Response): Promise<void> {
    this.logger.debug(`Authorization request received for client_id: ${query.client_id}`)

    // Service stores parameters and returns authorization request ID
    const authRequestId = await this.oauth2Service.storeAuthorizationRequest(query)

    // Controller builds redirect URL using service builder function
    // Includes redirect_uri and state for frontend error handling (frontend may send them back, but they're already stored in DB)
    const loginUrl = this.oauth2Service.buildLoginRedirectUrl(query, authRequestId)

    // RFC 9700: Use 303 See Other for OAuth2 redirects
    res.redirect(HttpStatus.SEE_OTHER, loginUrl)
  }

  @Post('store')
  @UseGuards(CognitoGuard, AuthRequestIdGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'OAuth2 Store Tokens Endpoint',
    description:
      'Store tokens after user authentication. Called by frontend with tokens and authorization request ID. The tokens must belong to the logged-in user.',
  })
  @ApiResponse({
    status: 200,
    description: 'Tokens successfully stored',
  })
  async storeTokens(
    @Body() body: StoreTokensRequestDto,
    @Req() request: RequestWithValidatedAuthorizationData,
    @User('sub') userSub: string
  ): Promise<void> {
    const authorizationRequest = request.authorizationRequestData

    this.logger.debug('Store tokens request received', {
      client_id: authorizationRequest.client_id,
      authRequestId: body.authRequestId,
      hasRefreshToken: !!body.refreshToken,
    })

    // Service stores tokens for the authorization request ID
    await this.oauth2Service.storeTokensForAuthRequest(
      body.authRequestId,
      authorizationRequest.client_id,
      body.refreshToken,
      userSub
    )
  }

  // CognitoGuard first, so an anonymous caller gets no redirect URL or state in the error
  @Get('continue')
  @UseGuards(CognitoGuard, AuthRequestIdGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'OAuth2 Continue Endpoint',
    description:
      'Complete authorization flow after tokens are stored via POST /oauth2/store. Called by frontend with authorization request ID as the logged-in user whose tokens were stored. Generates authorization grant and returns the client redirect_uri with the authorization code; the frontend navigates there.',
  })
  @ApiResponse({
    status: 200,
    description: 'Client redirect_uri with authorization code and state (if provided)',
    type: ContinueResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'OAuth2 error; includes redirectUrl (client redirect_uri with error parameters) when the redirect_uri is known (RFC 6749 Section 4.1.2.1)',
  })
  async continueComplete(
    @Query() query: ContinueRequestDto,
    @Req() request: RequestWithValidatedAuthorizationData,
    @User('sub') userSub: string
  ): Promise<ContinueResponseDto> {
    const authRequestData = request.authorizationRequestData

    this.logger.debug('Continue complete request received', {
      client_id: authRequestData.client_id,
      authRequestId: query.authRequestId,
    })

    // Service generates authorization code and returns response DTO
    const authResponse = await this.oauth2Service.continueAuthorization(
      query.authRequestId,
      authRequestData,
      userSub
    )

    // Controller builds redirect URL using service builder function
    const redirectUrl = this.oauth2Service.buildAuthorizationResponseRedirectUrl(
      authRequestData.redirect_uri,
      authResponse
    )

    return { redirectUrl }
  }

  @Post('token')
  @ApiExtraModels(TokenRequestDto, RefreshTokenRequestDto)
  @UsePipes(TokenRequestValidationPipe)
  @UseGuards(TokenRequestGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'OAuth2 Token Endpoint',
    description:
      'Exchange authorization code for tokens or refresh access token. Returns JSON response per RFC 6749 Section 5.1.',
  })
  @ApiBody({
    description: 'Token request - use authorization_code or refresh_token grant type',
    schema: {
      oneOf: [
        { $ref: getSchemaPath(TokenRequestDto) },
        { $ref: getSchemaPath(RefreshTokenRequestDto) },
      ],
      discriminator: {
        propertyName: 'grant_type',
        mapping: {
          authorization_code: getSchemaPath(TokenRequestDto),
          refresh_token: getSchemaPath(RefreshTokenRequestDto),
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Token exchange successful',
    type: TokenResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Token request failed with OAuth2 error (RFC 6749 Section 5.2). Always returns HTTP 400 Bad Request with error details in JSON body',
    type: OAuth2TokenErrorDto,
  })
  async token(@Body() body: TokenRequestUnion, @Req() req: Request): Promise<TokenResponseDto> {
    this.logger.debug(`Token request received for grant_type: ${body.grant_type}`)

    // Normalize client credentials: extract from validated credentials in request (set by TokenRequestGuard)
    const request = req as RequestWithClientCredentials
    if (request.tokenClientId && request.oauth2ClientSecret) {
      body.client_id = request.tokenClientId
      body.client_secret = request.oauth2ClientSecret
    }

    return this.oauth2Service.token(body)
  }

  @Get('info')
  @UseGuards(AuthRequestIdGuard)
  @ApiOperation({
    summary: 'OAuth2 Client Info Endpoint',
    description: 'Get client information (client id and client name) by authorization request id.',
  })
  @ApiResponse({
    status: 200,
    description: 'Client information retrieved successfully',
    type: ClientInfoResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid request or client not found',
    type: OAuth2AuthorizationErrorDto,
  })
  info(
    @Query() query: ClientInfoRequestDto,
    @Req() request: RequestWithValidatedAuthorizationData
  ): ClientInfoResponseDto {
    const authRequestData = request.authorizationRequestData

    this.logger.debug('Info request received', {
      client_id: authRequestData.client_id,
      authRequestId: query.authRequestId,
    })

    return this.oauth2Service.getClientInfo(authRequestData.client_id)
  }
}
