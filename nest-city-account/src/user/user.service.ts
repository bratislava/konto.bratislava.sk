// TODO - communication state to LEGAL_ENTITY
import { ErrorFactoryService, LineLoggerService } from '@bratislava/log-nest'
import { Injectable } from '@nestjs/common'

import { AdminErrorsEnum, AdminErrorsResponseEnum } from '../admin/admin.errors.enum'
import {
  CustomErrorAdminTypesEnum,
  CustomErrorAdminTypesResponseEnum,
} from '../admin/dtos/error.dto'
import { BloomreachOutboxService } from '../bloomreach/bloomreach-outbox.service'
import {
  CognitoUserAttributesTierEnum,
  ConsentEnum,
  DeliveryMethodEnum,
  DeliveryMethodUserPreferenceEnum,
  LoginClientEnum,
  User,
} from '../generated/prisma/client'
import {
  GetNewVerifiedUsersBirthNumbersResponseDto,
  ResponseUserByBirthNumberDto,
} from '../integration/dtos/integration-response.dto'
import { CustomErrorNorisTypesEnum, CustomErrorNorisTypesResponseEnum } from '../noris/noris.errors'
import { NorisDeliveryMethodService } from '../noris/services/noris-delivery-method.service'
import { ACTIVE_USER_FILTER, PrismaService } from '../prisma/prisma.service'
import { getTaxDeadlineDate } from '../utils/constants/tax-deadline'
import {
  CognitoGetUserData,
  CognitoUserAccountTypesEnum,
  CognitoUserAttributesEnum,
} from '../utils/global-dtos/cognito.dto'
import { CognitoSubservice } from '../utils/subservices/cognito.subservice'
import {
  ResponseLegalPersonDataDto,
  ResponseLegalPersonDataSimpleDto,
} from './dtos/gdpr.legalperson.dto'
import { ResponseUserDataBasicDto, ResponseUserDataDto } from './dtos/gdpr.user.dto'
import {
  LegalPersonContactAndIdInfoResponseDto,
  UserContactAndIdInfoResponseDto,
} from './dtos/user-contact-info.dto'
import {
  AnonymizeResponse,
  DeactivateAccountResponseDto,
  MarkDeceasedAccountResponseDto,
} from './dtos/user-modification-response.dto'
import { IdentityVerificationService } from './identity-verification.service'
import { IdentityVerificationRevokeReasonEnum } from './identity-verification.types'
import { UserErrorsEnum, UserErrorsResponseEnum } from './user.error.enum'
import { UserDataSubservice } from './utils/subservice/user-data.subservice'

const USER_REQUEST_LIMIT = 100

@Injectable()
export class UserService {
  constructor(
    private userDataSubservice: UserDataSubservice,
    private prisma: PrismaService,
    private errorFactoryService: ErrorFactoryService,
    private bloomreachOutboxService: BloomreachOutboxService,
    private cognitoSubservice: CognitoSubservice,
    private identityVerificationService: IdentityVerificationService,
    private norisDeliveryMethodService: NorisDeliveryMethodService,
    private readonly logger: LineLoggerService
  ) {}

  private async hasChangedDeliveryMethodAfterDeadline(userId: string): Promise<boolean> {
    const now = new Date()
    const deadline = getTaxDeadlineDate()

    if (now < deadline) {
      return false
    }

    const { active, locked } =
      await this.userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates({ id: userId })

    // If EDESK is activated after the deadline, the information is sent directly to Noris.
    // We are legally required to communicate with residents via EDESK once it is active.
    if (active?.deliveryMethod === DeliveryMethodEnum.EDESK) {
      return false
    }

    // If the user was verified after the deadline, his locked delivery method will be NULL. The default delivery method is POSTAL.
    // Therefore, if the user has selected POSTAL as a delivery method, we should not consider it as a change.
    if (active?.deliveryMethod === DeliveryMethodEnum.POSTAL && !locked?.deliveryMethod) {
      return false
    }

    return active?.deliveryMethod !== locked?.deliveryMethod
  }

  private async convertUserToResponseUserData(
    user: Omit<User, 'ifo'>,
    tier: CognitoUserAttributesTierEnum
  ): Promise<ResponseUserDataDto> {
    const officialCorrespondenceChannel = await this.userDataSubservice.getActiveDeliveryMethod(
      user.id
    )
    const showEmailCommunicationBanner =
      await this.userDataSubservice.getShowEmailCommunicationBanner(user.id, !!user.birthNumber)
    const consents = await this.userDataSubservice.getUserConsents(user.id)
    return {
      ...user,
      accountType: CognitoUserAccountTypesEnum.PHYSICAL_ENTITY,
      tier,
      officialCorrespondenceChannel,
      showEmailCommunicationBanner,
      consents,
      hasChangedDeliveryMethodAfterDeadline: await this.hasChangedDeliveryMethodAfterDeadline(
        user.id
      ),
    }
  }

  // CognitoStrategy has set the tier and account type from the database.
  async upsertUserData(cognitoUserData: CognitoGetUserData): Promise<ResponseUserDataDto> {
    const user = await this.userDataSubservice.upsertUser(cognitoUserData)
    return await this.convertUserToResponseUserData(
      user,
      cognitoUserData[CognitoUserAttributesEnum.TIER] ?? CognitoUserAttributesTierEnum.NEW
    )
  }

  // CognitoStrategy has set the tier and account type from the database.
  async upsertLegalPersonData(
    cognitoUserData: CognitoGetUserData
  ): Promise<ResponseLegalPersonDataDto> {
    const user = await this.userDataSubservice.upsertLegalPerson(cognitoUserData)
    const consents = await this.userDataSubservice.getLegalPersonConsents(user.id)
    return {
      ...user,
      accountType: cognitoUserData[CognitoUserAttributesEnum.ACCOUNT_TYPE],
      tier: cognitoUserData[CognitoUserAttributesEnum.TIER] ?? CognitoUserAttributesTierEnum.NEW,
      consents,
    }
  }

  async recordUserLoginClient(externalId: string, loginClient: LoginClientEnum): Promise<void> {
    const user = await this.userDataSubservice.getUserByExternalId(externalId)
    if (!user) {
      throw this.errorFactoryService.NotFoundException({
        errorEnum: UserErrorsEnum.USER_NOT_FOUND,
        message: `User not found for Cognito ID: ${externalId}`,
        console: `Failed to record login client '${loginClient}' for user with Cognito ID: ${externalId}. User does not exist in database.`,
      })
    }
    await this.userDataSubservice.recordUserLoginClient(loginClient, user.id)
  }

  async recordLegalPersonLoginClient(
    externalId: string,
    loginClient: LoginClientEnum
  ): Promise<void> {
    const legalPerson = await this.userDataSubservice.getLegalPersonByExternalId(externalId)
    if (!legalPerson) {
      throw this.errorFactoryService.NotFoundException({
        errorEnum: UserErrorsEnum.USER_NOT_FOUND,
        message: `Legal person not found for Cognito ID: ${externalId}`,
        console: `Failed to record login client '${loginClient}' for legal person with Cognito ID: ${externalId}. Legal person does not exist in database.`,
      })
    }
    await this.userDataSubservice.recordLegalPersonLoginClient(loginClient, legalPerson.id)
  }

  // Revoke first, so a failure in between can't leave a verified account without identifiers.
  async removeBirthNumber(id: string): Promise<ResponseUserDataDto> {
    const tier = await this.identityVerificationService.revokeVerifications(
      id,
      IdentityVerificationRevokeReasonEnum.BIRTH_NUMBER_REMOVED
    )
    const user = await this.userDataSubservice.removeUserBirthNumber(id)
    return await this.convertUserToResponseUserData(user, tier)
  }

  async removeLegalPersonBirthNumber(id: string, accountType: CognitoUserAccountTypesEnum) {
    const tier = await this.identityVerificationService.revokeVerifications(
      id,
      IdentityVerificationRevokeReasonEnum.BIRTH_NUMBER_REMOVED
    )
    const user = await this.userDataSubservice.removeLegalPersonBirthNumber(id)
    const consents = await this.userDataSubservice.getLegalPersonConsents(user.id)
    return {
      ...user,
      accountType,
      tier,
      officialCorrespondenceChannel: null,
      consents,
      showEmailCommunicationBanner: false, // TODO add this for legal persons
      hasChangedDeliveryMethodAfterDeadline: false,
    }
  }
  async changeUserEmail(id: string, newEmail: string): Promise<ResponseUserDataBasicDto> {
    try {
      const user = await this.prisma.user.update({
        where: {
          externalId: id,
        },
        data: {
          email: newEmail,
        },
      })
      const officialCorrespondenceChannel = await this.userDataSubservice.getActiveDeliveryMethod(
        user.id
      )
      const showEmailCommunicationBanner =
        await this.userDataSubservice.getShowEmailCommunicationBanner(user.id, !!user.birthNumber)
      return {
        ...user,
        officialCorrespondenceChannel,
        showEmailCommunicationBanner,
        hasChangedDeliveryMethodAfterDeadline: await this.hasChangedDeliveryMethodAfterDeadline(
          user.id
        ),
      }
    } catch (error) {
      throw this.errorFactoryService.NotFoundException({
        errorEnum: UserErrorsEnum.USER_NOT_FOUND,
        message: UserErrorsResponseEnum.USER_NOT_FOUND,
        console: { externalId: id },
        error,
      })
    }
  }

  async changeLegalPersonEmail(
    id: string,
    newEmail: string
  ): Promise<ResponseLegalPersonDataSimpleDto> {
    try {
      const user = await this.prisma.legalPerson.update({
        where: {
          externalId: id,
        },
        data: {
          email: newEmail,
        },
      })

      return user
    } catch (error) {
      throw this.errorFactoryService.NotFoundException({
        errorEnum: UserErrorsEnum.USER_NOT_FOUND,
        message: UserErrorsResponseEnum.USER_NOT_FOUND,
        console: { externalId: id },
        error,
      })
    }
  }

  /**
   * Gets or creates user/legal person from Cognito user data as raw database entity
   *
   * @param cognitoUserData Cognito user data
   * @returns raw database entity without additional computed fields
   */
  async upsertUserOrLegalPersonRaw(cognitoUserData: CognitoGetUserData) {
    const { accountType } = await this.identityVerificationService.getIdentity(
      cognitoUserData.idUser,
      cognitoUserData[CognitoUserAttributesEnum.ACCOUNT_TYPE]
    )
    switch (accountType) {
      case CognitoUserAccountTypesEnum.PHYSICAL_ENTITY: {
        return this.userDataSubservice.upsertUser(cognitoUserData, true)
      }
      case CognitoUserAccountTypesEnum.LEGAL_ENTITY:
      case CognitoUserAccountTypesEnum.SELF_EMPLOYED_ENTITY: {
        return this.userDataSubservice.upsertLegalPerson(cognitoUserData)
      }
      default:
        throw this.errorFactoryService.UnprocessableEntityException({
          errorEnum: UserErrorsEnum.COGNITO_TYPE_ERROR,
          message: UserErrorsResponseEnum.COGNITO_TYPE_ERROR,
          console: {
            userSub: cognitoUserData.sub,
            accountType,
            tier: cognitoUserData[CognitoUserAttributesEnum.TIER],
          },
        })
    }
  }

  async upsertUserOrLegalPerson(
    cognitoUserData: CognitoGetUserData
  ): Promise<ResponseUserDataDto | ResponseLegalPersonDataDto> {
    const accountType = cognitoUserData[CognitoUserAttributesEnum.ACCOUNT_TYPE]

    switch (accountType) {
      case CognitoUserAccountTypesEnum.PHYSICAL_ENTITY:
        return this.upsertUserData(cognitoUserData)
      case CognitoUserAccountTypesEnum.LEGAL_ENTITY:
      case CognitoUserAccountTypesEnum.SELF_EMPLOYED_ENTITY:
        return this.upsertLegalPersonData(cognitoUserData)
      default:
        throw this.errorFactoryService.UnprocessableEntityException({
          errorEnum: UserErrorsEnum.COGNITO_TYPE_ERROR,
          message: UserErrorsResponseEnum.COGNITO_TYPE_ERROR,
          console: {
            userSub: cognitoUserData.sub,
            accountType,
            tier: cognitoUserData[CognitoUserAttributesEnum.TIER],
          },
        })
    }
  }

  async recordLoginClient(
    cognitoUserData: CognitoGetUserData,
    loginClient: LoginClientEnum
  ): Promise<void> {
    const accountType = cognitoUserData[CognitoUserAttributesEnum.ACCOUNT_TYPE]
    const externalId = cognitoUserData.idUser

    switch (accountType) {
      case CognitoUserAccountTypesEnum.PHYSICAL_ENTITY:
        await this.recordUserLoginClient(externalId, loginClient)
        return
      case CognitoUserAccountTypesEnum.LEGAL_ENTITY:
      case CognitoUserAccountTypesEnum.SELF_EMPLOYED_ENTITY:
        await this.recordLegalPersonLoginClient(externalId, loginClient)
        return
      default:
        throw this.errorFactoryService.UnprocessableEntityException({
          errorEnum: UserErrorsEnum.COGNITO_TYPE_ERROR,
          message: UserErrorsResponseEnum.COGNITO_TYPE_ERROR,
          console: {
            externalId,
            accountType,
            tier: cognitoUserData[CognitoUserAttributesEnum.TIER],
          },
        })
    }
  }

  async getContactAndIdInfoByExternalId(
    externalId: string
  ): Promise<UserContactAndIdInfoResponseDto | LegalPersonContactAndIdInfoResponseDto> {
    // Get data from Cognito
    const cognitoData = await this.cognitoSubservice.getDataFromCognito(externalId)
    const { accountType } = await this.identityVerificationService.getIdentity(
      externalId,
      cognitoData[CognitoUserAttributesEnum.ACCOUNT_TYPE]
    )

    switch (accountType) {
      case CognitoUserAccountTypesEnum.PHYSICAL_ENTITY: {
        // Get user from database
        const user = await this.userDataSubservice.getUserByExternalId(externalId)
        if (!user) {
          throw this.errorFactoryService.NotFoundException({
            errorEnum: UserErrorsEnum.USER_NOT_FOUND,
            message: `User not found for external ID: ${externalId}`,
            console: { accountType, tier: cognitoData[CognitoUserAttributesEnum.TIER] },
          })
        }

        return {
          externalId,
          accountType,
          email: cognitoData.email,
          firstName: cognitoData.given_name,
          lastName: cognitoData.family_name,
          birthNumber: user.birthNumber ?? undefined,
        }
      }
      case CognitoUserAccountTypesEnum.LEGAL_ENTITY:
      case CognitoUserAccountTypesEnum.SELF_EMPLOYED_ENTITY: {
        // Get legal person from database
        const legalPerson = await this.userDataSubservice.getLegalPersonByExternalId(externalId)
        if (!legalPerson) {
          throw this.errorFactoryService.NotFoundException({
            errorEnum: UserErrorsEnum.USER_NOT_FOUND,
            message: `Legal person not found for external ID: ${externalId}`,
            console: { accountType, tier: cognitoData[CognitoUserAttributesEnum.TIER] },
          })
        }

        return {
          externalId,
          accountType,
          email: cognitoData.email,
          name: cognitoData.name,
          ico: legalPerson.ico ?? undefined,
        }
      }
      default:
        throw this.errorFactoryService.UnprocessableEntityException({
          errorEnum: UserErrorsEnum.COGNITO_TYPE_ERROR,
          message: UserErrorsResponseEnum.COGNITO_TYPE_ERROR,
          console: {
            externalId,
            accountType,
            tier: cognitoData[CognitoUserAttributesEnum.TIER],
          },
        })
    }
  }

  async getUserDataByBirthNumber(birthNumber: string): Promise<ResponseUserByBirthNumberDto> {
    const user = await this.prisma.user.findUnique({
      where: { birthNumber, ...ACTIVE_USER_FILTER },
    })
    if (!user) {
      throw this.errorFactoryService.NotFoundException({
        errorEnum: AdminErrorsEnum.BIRTH_NUMBER_NOT_FOUND,
        message: AdminErrorsResponseEnum.BIRTH_NUMBER_NOT_FOUND,
      })
    }
    return {
      email: user.email,
      birthNumber: user.birthNumber,
      externalId: user.externalId,
      userAttribute: user.userAttribute,
      taxDeliveryMethodAtLockDate: user.taxDeliveryMethodAtLockDate,
    }
  }

  /**
   * Similar to function getUserDataByBirthNumber, returns data about users based on their birth number, but instead of
   * separately, it does it in batch in one request.
   * @param birthNumbers Array of birth numbers without slash, for which users should be retrieved from database.
   * @returns A map of birth numbers (those which were found in database) to user information.
   */
  async getUsersDataByBirthNumbers(
    birthNumbers: string[]
  ): Promise<Record<string, ResponseUserByBirthNumberDto>> {
    const users = await this.prisma.user.findMany({
      where: {
        birthNumber: {
          in: birthNumbers,
        },
        ...ACTIVE_USER_FILTER,
      },
    })
    const result: Record<string, ResponseUserByBirthNumberDto> = {}

    for (const user of users) {
      if (!user.birthNumber) {
        continue
      }

      result[user.birthNumber] = {
        email: user.email,
        birthNumber: user.birthNumber,
        externalId: user.externalId,
        userAttribute: user.userAttribute,
        taxDeliveryMethodAtLockDate: user.taxDeliveryMethodAtLockDate,
      }
    }

    return result
  }

  async deactivateAccount(externalId: string): Promise<DeactivateAccountResponseDto> {
    const cognitoUser = await this.cognitoSubservice.getDataFromCognito(externalId)
    await this.cognitoSubservice.cognitoDeactivateUser(externalId)
    await this.cognitoSubservice.deactivateCognitoMail(externalId, cognitoUser.email)

    const { accountType } = await this.identityVerificationService.getIdentity(
      externalId,
      cognitoUser[CognitoUserAttributesEnum.ACCOUNT_TYPE]
    )
    // We also need to change the account to unverified, since we delete birthNumber from database
    await this.identityVerificationService.revokeVerifications(
      externalId,
      IdentityVerificationRevokeReasonEnum.ACCOUNT_DEACTIVATED
    )
    await this.bloomreachOutboxService.trackCustomer(externalId)

    let removedUser: User | null = null
    switch (accountType) {
      case CognitoUserAccountTypesEnum.PHYSICAL_ENTITY:
        removedUser = await this.userDataSubservice.removeUserDataFromDatabase(externalId)
        break
      case CognitoUserAccountTypesEnum.LEGAL_ENTITY:
      case CognitoUserAccountTypesEnum.SELF_EMPLOYED_ENTITY:
        await this.userDataSubservice.removeLegalPersonDataFromDatabase(externalId)
        break
      default:
        throw this.errorFactoryService.UnprocessableEntityException({
          errorEnum: UserErrorsEnum.COGNITO_TYPE_ERROR,
          message: UserErrorsResponseEnum.COGNITO_TYPE_ERROR,
          console: {
            externalId,
            accountType,
            tier: cognitoUser[CognitoUserAttributesEnum.TIER],
          },
        })
    }

    await this.bloomreachOutboxService.anonymizeCustomer(externalId)

    // Acquire the same per-birth-number advisory lock that the Noris update cron uses.
    // This ensures the removal always lands after any in-flight cron write for this user,
    // so the delivery method is always removed from Noris as the final state.
    let taxDeliveryMethodsRemoved = true
    if (removedUser?.birthNumber) {
      const { birthNumber } = removedUser
      try {
        await this.prisma.$transaction(async (tx) => {
          await NorisDeliveryMethodService.acquireDeliveryMethodLock(tx, birthNumber)
          await this.norisDeliveryMethodService.removeDeliveryMethodsFromNoris(birthNumber)
        })
      } catch (error) {
        this.logger.error(
          this.errorFactoryService.InternalServerErrorException({
            errorEnum: CustomErrorNorisTypesEnum.FAILED_TO_REMOVE_DELIVERY_METHOD_FROM_NORIS,
            message: CustomErrorNorisTypesResponseEnum.FAILED_TO_REMOVE_DELIVERY_METHOD_FROM_NORIS,
            console: { externalId, userId: removedUser.id, accountType },
            error,
          })
        )
        taxDeliveryMethodsRemoved = false
      }
    }

    return {
      success: true,
      bloomreachRemoved: AnonymizeResponse.SUCCESS,
      taxDeliveryMethodsRemoved,
    }
  }

  async markAccountsAsDeceased(birthNumberList: string[]): Promise<MarkDeceasedAccountResponseDto> {
    const users = await this.prisma.user.updateManyAndReturn({
      where: {
        birthNumber: {
          in: birthNumberList,
        },
        ...ACTIVE_USER_FILTER,
      },
      data: {
        isDeceased: true,
        markedDeceasedAt: new Date(),
      },
      select: {
        externalId: true,
        birthNumber: true,
        email: true,
      },
    })

    const foundResults: {
      birthNumber: string
      databaseMarked: boolean
      cognitoArchived: boolean
      bloomreachRemoved?: AnonymizeResponse
    }[] = await Promise.all(
      users
        .filter(
          (item): item is { externalId: string; email: string; birthNumber: string } =>
            item.birthNumber !== null
        )
        .map(async (item) => {
          if (!item.externalId || !item.email) {
            return { birthNumber: item.birthNumber, databaseMarked: true, cognitoArchived: false }
          }

          let cognitoSuccess = true
          try {
            await this.cognitoSubservice.cognitoDeactivateUser(item.externalId)
          } catch (error) {
            cognitoSuccess = false
            this.logger.warn(
              'Failed to deactivate Cognito user while marking account as deceased',
              { externalId: item.externalId },
              error
            )
          }

          await this.bloomreachOutboxService.anonymizeCustomer(item.externalId)
          return {
            birthNumber: item.birthNumber,
            databaseMarked: true,
            cognitoArchived: cognitoSuccess,
            bloomreachRemoved: AnonymizeResponse.SUCCESS,
          }
        })
    )

    const foundBirthNumbers = users.map((user) => user.birthNumber)

    const notFoundBirthNumbers = birthNumberList.filter(
      (birthNumber) => !foundBirthNumbers.includes(birthNumber)
    )

    const notFoundResults = notFoundBirthNumbers.map((birthNumber) => ({
      birthNumber,
      databaseMarked: false,
      cognitoArchived: false,
    }))

    return { results: [...foundResults, ...notFoundResults] }
  }

  async getNewVerifiedUsersBirthNumbers(
    since: Date,
    take?: number
  ): Promise<GetNewVerifiedUsersBirthNumbersResponseDto> {
    // Take one more, so that we can return nextSince for the next user
    // We can't do date+1, because two users can have the same timestamp
    // This should be sufficient, if we do not expect 100+ users with the same timestamp
    const limitedTake = Math.min(take ?? USER_REQUEST_LIMIT, USER_REQUEST_LIMIT) + 1
    const users = await this.prisma.user.findMany({
      select: {
        birthNumber: true,
        lastVerificationIdentityCard: true,
      },
      where: {
        lastVerificationIdentityCard: { gte: since },
        birthNumber: {
          not: null,
        },
        ...ACTIVE_USER_FILTER,
      },
      orderBy: {
        lastVerificationIdentityCard: 'asc',
      },
      take: limitedTake,
    })

    if (
      users.length === limitedTake &&
      limitedTake >= 2 &&
      users[0].lastVerificationIdentityCard?.getTime() ===
        users[users.length - 1].lastVerificationIdentityCard?.getTime()
    ) {
      // If this happens because of manual edit in the database, please add random jitter to the dates
      throw this.errorFactoryService.InternalServerErrorException({
        errorEnum: CustomErrorAdminTypesEnum.TOO_MANY_USERS_VERIFIED_WITH_THE_SAME_TIMESTAMP,
        message: CustomErrorAdminTypesResponseEnum.TOO_MANY_USERS_VERIFIED_WITH_THE_SAME_TIMESTAMP,
        console: {
          since,
          take,
          limitedTake,
          sharedTimestamp: users[0].lastVerificationIdentityCard,
        },
      })
    }

    const lastVerify = users[users.length - 1]?.lastVerificationIdentityCard
    // Default: no users -> return request timestamp
    let nextSince: Date = since
    if (users.length > 0 && lastVerify) {
      if (users.length < limitedTake) {
        // End of list for now, advance timestamp one millisecond
        nextSince = new Date(lastVerify.getTime() + 1)
      } else {
        // Last entry is one over take. We want to return the timestamp of this
        // entry for the next call, but not the entry itself
        nextSince = lastVerify
        users.pop()
      }
    }

    const birthNumbers = users
      .filter((user): user is User & { birthNumber: string } => user.birthNumber !== null)
      .map((user) => user.birthNumber)

    return { birthNumbers, nextSince }
  }

  async getUserLoginClientList(client: LoginClientEnum) {
    return await this.userDataSubservice.getUserLoginClientList(client)
  }

  async setDeliveryMethodPreference(
    cognitoUserData: CognitoGetUserData,
    deliveryMethod: DeliveryMethodUserPreferenceEnum
  ) {
    const accountType = cognitoUserData[CognitoUserAttributesEnum.ACCOUNT_TYPE]
    switch (accountType) {
      case CognitoUserAccountTypesEnum.PHYSICAL_ENTITY: {
        await this.userDataSubservice.setDeliveryMethodPreference(
          cognitoUserData.sub,
          deliveryMethod
        )
        break
      }
      case CognitoUserAccountTypesEnum.LEGAL_ENTITY:
      case CognitoUserAccountTypesEnum.SELF_EMPLOYED_ENTITY:
      default: {
        throw this.errorFactoryService.UnprocessableEntityException({
          errorEnum: UserErrorsEnum.COGNITO_TYPE_ERROR,
          message: UserErrorsResponseEnum.COGNITO_TYPE_ERROR,
          console: {
            userSub: cognitoUserData.sub,
            accountType,
            tier: cognitoUserData[CognitoUserAttributesEnum.TIER],
            deliveryMethod,
          },
        })
      }
    }
  }

  async updateGdprConsent(
    cognitoUserData: CognitoGetUserData,
    consentType: ConsentEnum,
    isGranted: boolean
  ): Promise<void> {
    const accountType = cognitoUserData[CognitoUserAttributesEnum.ACCOUNT_TYPE]
    const consents = [{ consentType, isGranted }]

    // Resolve the right entity, persist the consent, and capture what the
    // single Bloomreach call below needs (id / externalId / isLegalPerson).
    switch (accountType) {
      case CognitoUserAccountTypesEnum.PHYSICAL_ENTITY: {
        const user = await this.userDataSubservice.getOrFallbackCreateUser(cognitoUserData)
        await this.userDataSubservice.setUserConsents(user.id, user.externalId, consents)
        break
      }
      case CognitoUserAccountTypesEnum.LEGAL_ENTITY:
      case CognitoUserAccountTypesEnum.SELF_EMPLOYED_ENTITY: {
        const legalPerson =
          await this.userDataSubservice.getOrFallbackCreateLegalPerson(cognitoUserData)
        await this.userDataSubservice.setLegalPersonConsents(
          legalPerson.id,
          legalPerson.externalId,
          consents
        )
        break
      }
      default:
        throw this.errorFactoryService.UnprocessableEntityException({
          errorEnum: UserErrorsEnum.COGNITO_TYPE_ERROR,
          message: UserErrorsResponseEnum.COGNITO_TYPE_ERROR,
          console: {
            userSub: cognitoUserData.sub,
            accountType,
            tier: cognitoUserData[CognitoUserAttributesEnum.TIER],
            consentType,
          },
        })
    }
  }
}
