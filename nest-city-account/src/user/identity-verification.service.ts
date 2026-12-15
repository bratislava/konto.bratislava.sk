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

const preferredKind = (accountType: CognitoUserAccountTypesEnum): Account['kind'] =>
  accountType === CognitoUserAccountTypesEnum.PHYSICAL_ENTITY ? 'USER' : 'LEGAL_PERSON'

/**
 * Source of truth for the tier: the active `IdentityVerification` records. Cognito
 * `custom:tier` and the `cognitoTier` columns are only a cache, written by `syncTier`.
 *
 * Old code picked the table by `custom:account_type`, which users can change, so one Cognito
 * account can have both a `User` and a `LegalPerson`. The methods for one of them take the account
 * type to pick it (`fo` the `User`, otherwise the `LegalPerson`). When the account has only one of
 * them, the database decides.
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
    const account = await this.findAccount(this.prisma, externalId, cognitoAccountType)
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
    accountType: CognitoUserAccountTypesEnum,
    method: IdentityVerificationMethodEnum
  ): Promise<CognitoUserAttributesTierEnum> {
    return this.prisma.$transaction(
      async (tx) => {
        const account = await this.lockAccount(tx, externalId, accountType)
        if (!account) {
          throw this.errorFactoryService.NotFoundException({
            errorEnum: UserErrorsEnum.USER_NOT_FOUND,
            message: UserErrorsResponseEnum.USER_NOT_FOUND,
            console: { externalId, accountType, method },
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

  /**
   * Revokes the verifications and runs `removeIdentifiers` in the same transaction, under the
   * account lock, so a verification recorded meanwhile can't stay active. The tier becomes `NEW`.
   */
  async revokeVerifications<T>(
    externalId: string,
    accountType: CognitoUserAccountTypesEnum,
    reason: IdentityVerificationRevokeReasonEnum,
    removeIdentifiers: (tx: Prisma.TransactionClient) => Promise<T>
  ): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        const account = await this.lockAccount(tx, externalId, accountType)
        if (account) {
          await tx.identityVerification.updateMany({
            where: { ...ownerWhere(account), revokedAt: null },
            data: { revokedAt: new Date(), revokedReason: reason },
          })
        }
        const removed = await removeIdentifiers(tx)
        await this.syncTier(tx, account, externalId, CognitoUserAttributesTierEnum.NEW)
        return removed
      },
      { timeout: IDENTITY_VERIFICATION_TRANSACTION_TIMEOUT_MS }
    )
  }

  /**
   * {@link revokeVerifications} for both the `User` and the `LegalPerson` of the Cognito account,
   * for deactivating it.
   */
  async revokeAllVerifications<T>(
    externalId: string,
    reason: IdentityVerificationRevokeReasonEnum,
    removeIdentifiers: (tx: Prisma.TransactionClient) => Promise<T>
  ): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        await this.lock(tx, externalId)
        await tx.identityVerification.updateMany({
          where: {
            revokedAt: null,
            OR: [{ user: { externalId } }, { legalPerson: { externalId } }],
          },
          data: { revokedAt: new Date(), revokedReason: reason },
        })
        const removed = await removeIdentifiers(tx)
        const tier = CognitoUserAttributesTierEnum.NEW
        await tx.user.updateMany({ where: { externalId }, data: { cognitoTier: tier } })
        await tx.legalPerson.updateMany({ where: { externalId }, data: { cognitoTier: tier } })
        await this.cognitoSubservice.changeTier(externalId, tier)
        return removed
      },
      { timeout: IDENTITY_VERIFICATION_TRANSACTION_TIMEOUT_MS }
    )
  }

  /** Doesn't change the tier of a verified account, so a late queue message can't lower it. */
  async setUnverifiedTier(
    externalId: string,
    accountType: CognitoUserAccountTypesEnum,
    tier: UnverifiedTier
  ): Promise<CognitoUserAttributesTierEnum> {
    return this.prisma.$transaction(
      async (tx) => {
        const account = await this.lockAccount(tx, externalId, accountType)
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
    externalId: string,
    accountType: CognitoUserAccountTypesEnum
  ): Promise<Account | null> {
    const user = await client.user.findUnique({
      where: { externalId },
      select: { id: true, cognitoTier: true, birthNumber: true },
    })
    const legalPerson = await client.legalPerson.findUnique({
      where: { externalId },
      select: { id: true, cognitoTier: true, ico: true, birthNumber: true },
    })

    const userAccount: Account | null = user && {
      kind: 'USER',
      id: user.id,
      cognitoTier: user.cognitoTier,
      hasVerifiedIdentifiers: user.birthNumber !== null,
    }
    const legalPersonAccount: Account | null = legalPerson && {
      kind: 'LEGAL_PERSON',
      id: legalPerson.id,
      cognitoTier: legalPerson.cognitoTier,
      hasVerifiedIdentifiers: legalPerson.ico !== null && legalPerson.birthNumber !== null,
    }

    if (userAccount && legalPersonAccount) {
      return preferredKind(accountType) === 'USER' ? userAccount : legalPersonAccount
    }
    return userAccount ?? legalPersonAccount
  }

  private async lock(tx: Prisma.TransactionClient, externalId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('identity_verification'), hashtext(${externalId}))`
  }

  private async lockAccount(
    tx: Prisma.TransactionClient,
    externalId: string,
    accountType: CognitoUserAccountTypesEnum
  ): Promise<Account | null> {
    await this.lock(tx, externalId)
    return this.findAccount(tx, externalId, accountType)
  }
}
