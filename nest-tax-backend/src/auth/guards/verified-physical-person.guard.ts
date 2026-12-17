import { ErrorEnum, ErrorFactoryService } from '@bratislava/log-nest'
import { addSlashToBirthNumber } from '@konto-shared/utils/birth-number'
import {
  Identity,
  IdentityRequirement,
  isAuthorized,
} from '@konto-shared/utils/identity-verification'
import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common'
import { isAxiosError } from 'axios'
import {
  CognitoUserAccountTypesEnum,
  CognitoUserAttributesTierEnum,
  ResponseLegalPersonDataDto,
  ResponseUserDataDto,
} from 'openapi-clients/city-account'

import ClientsService from '../../clients/clients.service'
import alertReporting from '../../utils/constants/error.alerts'
import {
  BratislavaUserDto,
  RequestWithBratislavaUser,
} from '../../utils/global-dtos/city-account.dto'

/** Personal taxes: only `fo` accounts, verified by ID card or eID. */
export const VERIFIED_PHYSICAL_PERSON: IdentityRequirement = {
  minTier: CognitoUserAttributesTierEnum.IdentityCard,
  accountTypes: [CognitoUserAccountTypesEnum.Fo],
}

/**
 * TODO(#1802 rollout): Return `user` directly once city-account returns `tier` and `accountType`.
 * Until then, only a verified user has a birth number and only a legal person has an `ico`.
 */
const identityOf = (
  user: ResponseUserDataDto | ResponseLegalPersonDataDto,
): Identity => {
  const { tier, accountType } = user as Partial<Identity>
  if (tier != null && accountType != null) {
    return { tier, accountType }
  }
  return {
    tier: user.birthNumber
      ? CognitoUserAttributesTierEnum.IdentityCard
      : CognitoUserAttributesTierEnum.New,
    accountType:
      'ico' in user
        ? CognitoUserAccountTypesEnum.Po
        : CognitoUserAccountTypesEnum.Fo,
  }
}

/**
 * Lets in only users that meet {@link VERIFIED_PHYSICAL_PERSON} by the tier and account type from
 * city-account, otherwise 403. Use after `AuthenticationGuard`. The user is then available through
 * `@BratislavaUser()`.
 */
@Injectable()
export class VerifiedPhysicalPersonGuard implements CanActivate {
  constructor(private readonly clientsService: ClientsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<RequestWithBratislavaUser>()
    request.bratislavaUser = await this.getUser(request.headers.authorization)
    return true
  }

  private async getUser(
    authorization: string | undefined,
  ): Promise<BratislavaUserDto> {
    const errorFactoryService = new ErrorFactoryService({ alertReporting })
    let userId: string | undefined
    let externalId: string | null | undefined
    try {
      const response =
        await this.clientsService.cityAccountApi.userControllerUpsertUser({
          headers: {
            Authorization: authorization,
          },
        })
      const user = response.data
      userId = user.id
      externalId = user.externalId

      const identity = identityOf(user)
      if (!isAuthorized(identity, VERIFIED_PHYSICAL_PERSON)) {
        throw errorFactoryService.ForbiddenException({
          errorEnum: ErrorEnum.FORBIDDEN_ERROR,
          message: 'Forbidden tier',
          console: {
            userId,
            externalId,
            ...identity,
            requirement: VERIFIED_PHYSICAL_PERSON,
          },
        })
      }

      // Only `fo` accounts get here, and city-account returns a User for them.
      if ('ico' in user) {
        throw new Error('Expected a User, got a LegalPerson')
      }
      if (user.birthNumber) {
        const birthNumberWithSlash: string = addSlashToBirthNumber(
          user.birthNumber,
          errorFactoryService,
          { userId: user.id, externalId: user.externalId },
        )
        return { ...user, birthNumber: birthNumberWithSlash }
      }
      throw new Error('Birth number is missing')
    } catch (error) {
      if (error instanceof HttpException) {
        throw error
      }
      if (!isAxiosError(error)) {
        throw errorFactoryService.InternalServerErrorException({
          errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
          message: 'Get or create user error',
          console: { userId, externalId },
          error,
        })
      }

      // The Authorization header is the end user's bearer token, so 401/403
      // from city-account mean the user's token is bad. Surface them as-is
      // instead of letting fromAxiosError's default treat them as our own
      // credentials failing (BAD_GATEWAY_AUTH_ERROR, which alerts).
      throw errorFactoryService.fromAxiosError(error, {
        statusOverrides: {
          [HttpStatus.UNAUTHORIZED]: {
            status: HttpStatus.UNAUTHORIZED,
            errorEnum: ErrorEnum.UNAUTHORIZED_ERROR,
            message: 'The provided authorization token is invalid or expired.',
          },
          [HttpStatus.FORBIDDEN]: {
            status: HttpStatus.FORBIDDEN,
            errorEnum: ErrorEnum.FORBIDDEN_ERROR,
            message:
              'The provided authorization token is not allowed to get or create this user.',
          },
          [HttpStatus.NOT_FOUND]: {
            status: HttpStatus.NOT_FOUND,
            errorEnum: ErrorEnum.NOT_FOUND_ERROR,
            message:
              'User could not be retrieved or created from city account.',
          },
        },
      })
    }
  }
}
