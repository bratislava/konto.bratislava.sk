import { ErrorFactoryService, LineLoggerService } from '@bratislava/log-nest'
import { Injectable } from '@nestjs/common'

import {
  UNVERIFY_USERS_WITH_FAILING_EDESK_UPDATE_DEFAULT_LIMIT,
  UNVERIFY_USERS_WITH_FAILING_EDESK_UPDATE_DEFAULT_MIN_FAIL_COUNT,
  UnverifyUsersWithFailingEdeskUpdateRequestDto,
} from '../admin/dtos/requests.admin.dto'
import {
  UnverifySkippedUserDto,
  UnverifySkipReasonEnum,
  UnverifyUsersWithFailingEdeskUpdateResponseDto,
} from '../admin/dtos/responses.admin.dto'
import { BloomreachUnverificationReasonEnum } from '../bloomreach/bloomreach.types'
import { BloomreachOutboxService } from '../bloomreach/bloomreach-outbox.service'
import {
  CognitoUserAttributesTierEnum,
  DeliveryMethodEnum,
  DeliveryMethodUserPreferenceEnum,
} from '../generated/prisma/enums'
import { NorisDeliveryMethodService } from '../noris/services/noris-delivery-method.service'
import { PrismaService } from '../prisma/prisma.service'
import { CognitoSubservice } from '../utils/subservices/cognito.subservice'
import { UserErrorsEnum, UserErrorsResponseEnum } from './user.error.enum'

export interface UnverifyCandidate {
  id: string
  externalId: string
  /** Should be set for every IDENTITY_CARD user, a missing one is skipped. */
  birthNumber: string | null
  taxDeliveryMethod: DeliveryMethodUserPreferenceEnum | null
  taxDeliveryMethodAtLockDate: DeliveryMethodEnum | null
  physicalEntityId: string
  hasUri: boolean
  hasIamRejection: boolean
}

/** Holds the Noris and Cognito calls made inside the transaction. */
const UNVERIFY_TRANSACTION_TIMEOUT_MS = 30_000

/**
 * Revokes the verification of users verified by RFO whose eDesk status we don't know, because
 * their eDesk update keeps failing or IAM rejected their lookup
 * (bratislava/private-konto.bratislava.sk#1806).
 */
@Injectable()
export class UserUnverificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cognitoSubservice: CognitoSubservice,
    private readonly norisDeliveryMethodService: NorisDeliveryMethodService,
    private readonly bloomreachOutboxService: BloomreachOutboxService,
    private readonly errorFactoryService: ErrorFactoryService,
    private readonly logger: LineLoggerService
  ) {}

  async unverifyUsersWithFailingEdeskUpdate({
    dryRun = true,
    limit = UNVERIFY_USERS_WITH_FAILING_EDESK_UPDATE_DEFAULT_LIMIT,
    afterUserId,
    minFailCount = UNVERIFY_USERS_WITH_FAILING_EDESK_UPDATE_DEFAULT_MIN_FAIL_COUNT,
  }: UnverifyUsersWithFailingEdeskUpdateRequestDto): Promise<UnverifyUsersWithFailingEdeskUpdateResponseDto> {
    // One extra row tells whether another page exists.
    const selected = await this.selectCandidates({
      limit: limit + 1,
      afterUserId,
      minFailCount,
    })
    const candidates = selected.slice(0, limit)
    const hasNextPage = selected.length > limit

    const eligible: UnverifyCandidate[] = []
    const skipped: UnverifySkippedUserDto[] = []
    const failed: string[] = []

    // Sequentially, to keep the load on Cognito and Noris low.
    for (const candidate of candidates) {
      const { externalId, id: userId, birthNumber } = candidate
      try {
        // Needed to remove the delivery method from Noris.
        if (!birthNumber) {
          skipped.push({ externalId, reason: UnverifySkipReasonEnum.MISSING_BIRTH_NUMBER })
          continue
        }

        if (!dryRun) {
          // eslint-disable-next-line no-await-in-loop -- intentionally sequential
          await this.unverifyUser({ ...candidate, birthNumber })
        }
        eligible.push(candidate)
      } catch (error) {
        this.logger.error(
          this.errorFactoryService.InternalServerErrorException({
            errorEnum: UserErrorsEnum.UNVERIFY_USER_FAILED,
            message: UserErrorsResponseEnum.UNVERIFY_USER_FAILED,
            console: { externalId, userId },
            error,
          })
        )
        failed.push(externalId)
      }
    }

    this.logger.log('Unverification of users with failing eDesk update finished', {
      dryRun,
      candidates: candidates.length,
      eligible: eligible.length,
      skipped: skipped.length,
      failed: failed.length,
    })

    return {
      dryRun,
      eligible: eligible.map((candidate) => candidate.externalId),
      stats: {
        withUri: eligible.filter((candidate) => candidate.hasUri).length,
        withoutUri: eligible.filter((candidate) => !candidate.hasUri).length,
        iamRejected: eligible.filter((candidate) => candidate.hasIamRejection).length,
        cityAccountPreference: eligible.filter(
          (candidate) =>
            candidate.taxDeliveryMethod === DeliveryMethodUserPreferenceEnum.CITY_ACCOUNT
        ).length,
        cityAccountLocked: eligible.filter(
          (candidate) => candidate.taxDeliveryMethodAtLockDate === DeliveryMethodEnum.CITY_ACCOUNT
        ).length,
      },
      skipped,
      failed,
      nextAfterUserId: hasNextPage ? candidates.at(-1)?.id : undefined,
    }
  }

  /**
   * Users with tier IDENTITY_CARD in the database whose linked PhysicalEntity
   * either failed the eDesk update at least `minFailCount` times in a row, or
   * was rejected by the IAM lookup. A rejected entity is excluded from further
   * lookups. Only user linked entities are checked.
   */
  private async selectCandidates({
    limit,
    afterUserId,
    minFailCount,
  }: {
    limit: number
    afterUserId: string | undefined
    minFailCount: number
  }): Promise<UnverifyCandidate[]> {
    //language=postgresql
    return this.prisma.$queryRaw<UnverifyCandidate[]>`SELECT u."id",
         u."externalId",
         u."birthNumber",
         u."taxDeliveryMethod",
         u."taxDeliveryMethodAtLockDate",
         pe."id"                AS "physicalEntityId",
         (pe."uri" IS NOT NULL)  AS "hasUri",
         (ilr."id" IS NOT NULL)  AS "hasIamRejection"
     FROM
         "User" u
         JOIN "PhysicalEntity" pe ON pe."userId" = u."id"
         LEFT JOIN "IdentityLookupRejection" ilr ON ilr."physicalEntityId" = pe."id"
     WHERE
         u."cognitoTier" = ${CognitoUserAttributesTierEnum.IDENTITY_CARD}::"CognitoUserAttributesTierEnum"
         AND u."isDeceased" = FALSE
         AND (pe."activeEdeskUpdateFailCount" >= ${minFailCount} OR ilr."id" IS NOT NULL)
         AND (${afterUserId ?? null}::uuid IS NULL OR u."id" > ${afterUserId ?? null}::uuid)
     ORDER BY
         u."id"
     LIMIT ${limit}
    `
  }

  /**
   * The database changes run first, then Noris, then Cognito, all before the
   * commit. A failure at any step rolls back the database, so the user stays a
   * candidate (tier IDENTITY_CARD in the database) and a rerun redoes every step.
   */
  private async unverifyUser({
    id,
    externalId,
    birthNumber,
    physicalEntityId,
  }: UnverifyCandidate & { birthNumber: string }): Promise<void> {
    // Holds the same per-birth-number lock as the Noris delivery method sync.
    // The sync skips users without a birth number, so once this commits, it
    // leaves the user alone.
    await this.prisma.$transaction(
      async (tx) => {
        await NorisDeliveryMethodService.acquireDeliveryMethodLock(tx, birthNumber)

        await tx.user.update({
          where: { id },
          data: {
            birthNumber: null,
            ifo: null,
            cognitoTier: CognitoUserAttributesTierEnum.NEW,
            taxDeliveryMethod: null,
            // Must be cleared together, a DB CHECK requires the lock date for a CITY_ACCOUNT lock.
            taxDeliveryMethodAtLockDate: null,
            taxDeliveryMethodCityAccountLockDate: null,
            lastTaxDeliveryMethodsUpdateYear: null,
            userIdCardVerify: { deleteMany: {} },
          },
        })

        // The PhysicalEntity row is kept, but unlinked and reset.
        await tx.physicalEntity.update({
          where: { id: physicalEntityId },
          data: {
            userId: null,
            uri: null,
            uriPossiblyOutdated: false,
            activeEdesk: null,
            activeEdeskUpdatedAt: null,
            activeEdeskUpdateFailedAt: null,
            activeEdeskUpdateFailCount: 0,
          },
        })
        await tx.identityLookupRejection.deleteMany({ where: { physicalEntityId } })

        await this.norisDeliveryMethodService.removeDeliveryMethodsFromNoris(birthNumber)
        // Not `UserTierService.changeTier`, its database write outside this transaction would
        // wait on the row lock held by the update above. `cognitoTier` is set in that update.
        await this.cognitoSubservice.changeTier(externalId, CognitoUserAttributesTierEnum.NEW)
      },
      { timeout: UNVERIFY_TRANSACTION_TIMEOUT_MS }
    )

    await this.bloomreachOutboxService.trackCustomer(externalId)
    await this.bloomreachOutboxService.trackUnverification(
      externalId,
      BloomreachUnverificationReasonEnum.IAM_NOT_FOUND
    )

    this.logger.log('Unverified user with failing eDesk update', { externalId, userId: id })
  }
}
