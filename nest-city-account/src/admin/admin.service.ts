import { ErrorFactoryService, LineLoggerService } from '@bratislava/log-nest'
import { Injectable } from '@nestjs/common'
import pLimit from 'p-limit'

import { CognitoUserAttributesTierEnum } from '../generated/prisma/enums'
import { PrismaService } from '../prisma/prisma.service'
import {
  DeactivateAccountResponseDto,
  MarkDeceasedAccountResponseDto,
} from '../user/dtos/user-modification-response.dto'
import { UserErrorsEnum, UserErrorsResponseEnum } from '../user/user.error.enum'
import { UserService } from '../user/user.service'
import { VerificationDataForUserResponseDto } from '../user-verification/dtos/verification-response.dto'
import { VerificationService } from '../user-verification/verification.service'
import { CognitoUserAttributesEnum } from '../utils/global-dtos/cognito.dto'
import { CognitoSubservice } from '../utils/subservices/cognito.subservice'
import { ManuallyVerifyUserRequestDto } from './dtos/requests.admin.dto'
import {
  FillCognitoTierResponseDto,
  OnlySuccessDto,
  UserVerifyState,
} from './dtos/responses.admin.dto'
import { COGNITO_SYNC_CONFIG_DB_KEY } from './utils/constants'

// TODO(#1802): Remove once the identity verification source of truth (#1802) is deployed to prod.
const FILL_COGNITO_TIER_CONCURRENCY = 10

/**
 * AdminService - Thin delegation layer for administrative operations
 *
 * @description
 * This service acts as a facade between AdminController and domain services. It provides
 * a consistent interface for administrative endpoints while keeping business logic in domain modules.
 *
 * @remarks
 * **Before adding code here, please note:**
 *
 * Business logic does NOT belong in this service. Implement functionality in the appropriate
 * domain service (UserService, VerificationService, PhysicalEntityService, etc.) and delegate
 * from here.
 *
 * Methods in this service should either:
 * 1. Simply delegate to a domain service (most common)
 * 2. Implement purely administrative functionality that doesn't belong to any domain (rare exception)
 *
 * If your functionality relates to a specific domain (users, verification, entities, etc.),
 * it belongs in that domain's service, not here.
 */
@Injectable()
export class AdminService {
  constructor(
    private cognitoSubservice: CognitoSubservice,
    private errorFactoryService: ErrorFactoryService,
    private prismaService: PrismaService,
    private readonly userService: UserService,
    private readonly verificationService: VerificationService,
    private readonly logger: LineLoggerService
  ) {}

  /**
   * Activates Cron job for sync of cognito users to db.
   * @returns void
   */
  async activateSyncCognitoToDb(): Promise<void> {
    await this.prismaService.config.update({
      where: { key: COGNITO_SYNC_CONFIG_DB_KEY },
      data: { value: { active: true } },
    })
  }

  /**
   * TODO(#1802): Remove once the identity verification source of truth (#1802) is deployed to prod.
   * Run it in every environment before #1802's migration, which needs the `cognitoTier` of every
   * account verified before the column existed (April 2024).
   */
  async fillCognitoTier(): Promise<FillCognitoTierResponseDto> {
    const [users, legalPersons] = await Promise.all([
      this.prismaService.user.findMany({
        where: { cognitoTier: null, birthNumber: { not: null } },
        select: { externalId: true },
      }),
      this.prismaService.legalPerson.findMany({
        where: { cognitoTier: null, birthNumber: { not: null }, ico: { not: null } },
        select: { externalId: true },
      }),
    ])
    const accounts = [
      ...users.map(({ externalId }) => ({ externalId, isLegalPerson: false })),
      ...legalPersons.map(({ externalId }) => ({ externalId, isLegalPerson: true })),
    ]

    const failedExternalIds: string[] = []
    await pLimit(FILL_COGNITO_TIER_CONCURRENCY).map(
      accounts,
      async ({ externalId, isLegalPerson }) => {
        try {
          const cognitoUser = await this.cognitoSubservice.getDataFromCognito(externalId)
          const cognitoTier =
            cognitoUser[CognitoUserAttributesEnum.TIER] ?? CognitoUserAttributesTierEnum.NEW
          // Only if still NULL, so a tier change made meanwhile isn't overwritten.
          const args = { where: { externalId, cognitoTier: null }, data: { cognitoTier } }
          await (isLegalPerson
            ? this.prismaService.legalPerson.updateMany(args)
            : this.prismaService.user.updateMany(args))
        } catch (error) {
          this.logger.warn('Failed to fill cognitoTier', { externalId, error })
          failedExternalIds.push(externalId)
        }
      }
    )

    return { filled: accounts.length - failedExternalIds.length, failedExternalIds }
  }

  /**
   * Gets all users from cognito and calls getOrCreate for each user.
   *
   * TODO this is only used in admin cron subservice. Refactor to cognito service and call from tasks module.
   *
   * @returns void
   */
  async syncCognitoToDb(): Promise<void> {
    const cognitoUsers = await this.cognitoSubservice.getAllCognitoUsers()

    for (const user of cognitoUsers) {
      if (!user.sub || !user.email) {
        throw this.errorFactoryService.UnprocessableEntityException({
          errorEnum: UserErrorsEnum.COGNITO_TYPE_ERROR,
          message: UserErrorsResponseEnum.COGNITO_TYPE_ERROR,
          console: {
            userSub: user.sub,
            hasEmail: !!user.email,
            cognitoUserCount: cognitoUsers.length,
          },
        })
      }
    }

    await Promise.all(
      cognitoUsers.map(async (user) => {
        try {
          await this.userService.upsertUserOrLegalPersonRaw(user)
        } catch (error) {
          this.logger.error(
            {
              userSub: user.sub,
              accountType: user[CognitoUserAttributesEnum.ACCOUNT_TYPE],
              tier: user[CognitoUserAttributesEnum.TIER],
            },
            error
          )
        }
      })
    )
  }

  async checkUserVerifyState(email: string): Promise<UserVerifyState> {
    return await this.verificationService.checkUserVerifyState(email)
  }

  async checkLegalPersonVerifyState(email: string): Promise<UserVerifyState> {
    return await this.verificationService.checkLegalPersonVerifyState(email)
  }

  async deactivateAccount(externalId: string): Promise<DeactivateAccountResponseDto> {
    return await this.userService.deactivateAccount(externalId)
  }

  async markAccountsAsDeceased(birthNumberList: string[]): Promise<MarkDeceasedAccountResponseDto> {
    return await this.userService.markAccountsAsDeceased(birthNumberList)
  }

  async getVerificationDataForUser(email: string): Promise<VerificationDataForUserResponseDto> {
    return await this.verificationService.getVerificationDataForUser(email)
  }

  async manuallyVerifyUser(
    email: string,
    data: ManuallyVerifyUserRequestDto
  ): Promise<OnlySuccessDto> {
    return await this.verificationService.manuallyVerifyUser(email, data)
  }
}
