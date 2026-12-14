import { ErrorFactoryService } from '@bratislava/log-nest'
import {
  hasMinimumTier,
  VERIFIED_TIERS_ASCENDING,
  VerifiedTier,
} from '@konto-shared/utils/identity-verification'
import { Injectable } from '@nestjs/common'

import { Prisma } from '../generated/prisma/client'
import {
  CognitoUserAttributesTierEnum,
  IdentityVerificationMethodEnum,
} from '../generated/prisma/enums'
import { PrismaService } from '../prisma/prisma.service'
import { CognitoUserAccountTypesEnum } from '../utils/global-dtos/cognito.dto'
import { CognitoSubservice } from '../utils/subservices/cognito.subservice'
import { IdentityVerificationRevokeReasonEnum, UnverifiedTier } from './identity-verification.types'
import { UserErrorsEnum, UserErrorsResponseEnum } from './user.error.enum'

const IDENTITY_VERIFICATION_TRANSACTION_TIMEOUT_MS = 15_000

const methodTier = {
  [IdentityVerificationMethodEnum.IDENTITY_CARD]: CognitoUserAttributesTierEnum.IDENTITY_CARD,
  [IdentityVerificationMethodEnum.EID]: CognitoUserAttributesTierEnum.EID,
  [IdentityVerificationMethodEnum.MANUAL]: CognitoUserAttributesTierEnum.IDENTITY_CARD,
} satisfies Record<IdentityVerificationMethodEnum, VerifiedTier>

interface Account {
  kind: 'USER' | 'LEGAL_PERSON'
  id: string
  cognitoTier: CognitoUserAttributesTierEnum | null
  /** The birth number (and for a LegalPerson the ICO) that a verification sets. */
  hasVerifiedIdentifiers: boolean
}

export interface AccountIdentity {
  accountType: CognitoUserAccountTypesEnum
  tier: CognitoUserAttributesTierEnum
}

const ownerWhere = (account: Account) =>
  account.kind === 'USER' ? { userId: account.id } : { legalPersonId: account.id }

/**
 * Source of truth for the tier: the active `IdentityVerification` records. Cognito
 * `custom:tier` and the `cognitoTier` columns are only a cache, written by `syncTier`.
 */
@Injectable()
export class IdentityVerificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cognitoSubservice: CognitoSubservice,
    private readonly errorFactoryService: ErrorFactoryService
  ) {}

  /**
   * A `User` is `fo` and a `LegalPerson` is `po` or `fo-p`, whatever `custom:account_type` says.
   * An account not in the database yet gets the Cognito type and `NEW`.
   */
  async getIdentity(
    externalId: string,
    cognitoAccountType: CognitoUserAccountTypesEnum
  ): Promise<AccountIdentity> {
    const account = await this.findAccount(this.prisma, externalId)
    if (!account) {
      return { accountType: cognitoAccountType, tier: CognitoUserAttributesTierEnum.NEW }
    }

    const verifiedTier = await this.getVerifiedTier(this.prisma, account)
    return {
      accountType: this.accountTypeOf(account, cognitoAccountType),
      tier: verifiedTier ?? this.cachedUnverifiedTier(account),
    }
  }

  async recordVerification(
    externalId: string,
    method: IdentityVerificationMethodEnum
  ): Promise<CognitoUserAttributesTierEnum> {
    return this.prisma.$transaction(
      async (tx) => {
        const account = await this.lockAccount(tx, externalId)
        if (!account) {
          throw this.errorFactoryService.NotFoundException({
            errorEnum: UserErrorsEnum.USER_NOT_FOUND,
            message: UserErrorsResponseEnum.USER_NOT_FOUND,
            console: { externalId, method },
          })
        }
        await tx.identityVerification.create({
          data: { ...ownerWhere(account), method, verifiedAt: new Date() },
        })
        return this.syncTier(tx, account, externalId, CognitoUserAttributesTierEnum.NEW)
      },
      { timeout: IDENTITY_VERIFICATION_TRANSACTION_TIMEOUT_MS }
    )
  }

  async revokeVerifications(
    externalId: string,
    reason: IdentityVerificationRevokeReasonEnum
  ): Promise<CognitoUserAttributesTierEnum> {
    return this.prisma.$transaction(
      async (tx) => {
        const account = await this.lockAccount(tx, externalId)
        if (account) {
          await tx.identityVerification.updateMany({
            where: { ...ownerWhere(account), revokedAt: null },
            data: { revokedAt: new Date(), revokedReason: reason },
          })
        }
        return this.syncTier(tx, account, externalId, CognitoUserAttributesTierEnum.NEW)
      },
      { timeout: IDENTITY_VERIFICATION_TRANSACTION_TIMEOUT_MS }
    )
  }

  /** Doesn't change the tier of a verified account, so a late queue message can't lower it. */
  async setUnverifiedTier(
    externalId: string,
    tier: UnverifiedTier
  ): Promise<CognitoUserAttributesTierEnum> {
    return this.prisma.$transaction(
      async (tx) => {
        const account = await this.lockAccount(tx, externalId)
        return this.syncTier(tx, account, externalId, tier)
      },
      { timeout: IDENTITY_VERIFICATION_TRANSACTION_TIMEOUT_MS }
    )
  }

  /** The only writer of the tier cache. Call it with the account locked. */
  private async syncTier(
    tx: Prisma.TransactionClient,
    account: Account | null,
    externalId: string,
    unverifiedTier: UnverifiedTier
  ): Promise<CognitoUserAttributesTierEnum> {
    const tier = (account && (await this.getVerifiedTier(tx, account))) ?? unverifiedTier
    if (account?.kind === 'USER') {
      await tx.user.update({ where: { id: account.id }, data: { cognitoTier: tier } })
    } else if (account?.kind === 'LEGAL_PERSON') {
      await tx.legalPerson.update({ where: { id: account.id }, data: { cognitoTier: tier } })
    }
    await this.cognitoSubservice.changeTier(externalId, tier)
    return tier
  }

  private async getVerifiedTier(
    client: Prisma.TransactionClient,
    account: Account
  ): Promise<VerifiedTier | null> {
    if (!account.hasVerifiedIdentifiers) {
      return null
    }
    const verifications = await client.identityVerification.findMany({
      where: { ...ownerWhere(account), revokedAt: null },
      select: { method: true },
    })
    const activeTiers = new Set<CognitoUserAttributesTierEnum>(
      verifications.map(({ method }) => methodTier[method])
    )
    return [...VERIFIED_TIERS_ASCENDING].reverse().find((tier) => activeTiers.has(tier)) ?? null
  }

  /**
   * Only for an account with no active verification. The ID card check states live only in the
   * cache; a verified tier there has no active record behind it, so it is stale and gives `NEW`.
   */
  private cachedUnverifiedTier(account: Account): CognitoUserAttributesTierEnum {
    const { cognitoTier } = account
    return cognitoTier === null ||
      hasMinimumTier(cognitoTier, CognitoUserAttributesTierEnum.IDENTITY_CARD)
      ? CognitoUserAttributesTierEnum.NEW
      : cognitoTier
  }

  private accountTypeOf(
    account: Account,
    cognitoAccountType: CognitoUserAccountTypesEnum
  ): CognitoUserAccountTypesEnum {
    if (account.kind === 'USER') {
      return CognitoUserAccountTypesEnum.PHYSICAL_ENTITY
    }
    return cognitoAccountType === CognitoUserAccountTypesEnum.SELF_EMPLOYED_ENTITY
      ? CognitoUserAccountTypesEnum.SELF_EMPLOYED_ENTITY
      : CognitoUserAccountTypesEnum.LEGAL_ENTITY
  }

  private async findAccount(
    client: Prisma.TransactionClient,
    externalId: string
  ): Promise<Account | null> {
    const legalPerson = await client.legalPerson.findUnique({
      where: { externalId },
      select: { id: true, cognitoTier: true, ico: true, birthNumber: true },
    })
    if (legalPerson) {
      return {
        kind: 'LEGAL_PERSON',
        id: legalPerson.id,
        cognitoTier: legalPerson.cognitoTier,
        hasVerifiedIdentifiers: legalPerson.ico !== null && legalPerson.birthNumber !== null,
      }
    }

    const user = await client.user.findUnique({
      where: { externalId },
      select: { id: true, cognitoTier: true, birthNumber: true },
    })
    if (user) {
      return {
        kind: 'USER',
        id: user.id,
        cognitoTier: user.cognitoTier,
        hasVerifiedIdentifiers: user.birthNumber !== null,
      }
    }

    return null
  }

  /** Serializes the tier changes of one account. */
  private async lockAccount(
    tx: Prisma.TransactionClient,
    externalId: string
  ): Promise<Account | null> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('identity_verification'), hashtext(${externalId}))`
    return this.findAccount(tx, externalId)
  }
}
