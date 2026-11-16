import { ErrorEnum, ErrorFactoryService, LineLoggerService } from '@bratislava/log-nest'
import { Injectable } from '@nestjs/common'

import BaConfigService from '../config/ba-config.service'
import { ConsentEnum } from '../generated/prisma/enums'
import { BloomreachUnverificationReasonEnum, Consent } from './bloomreach.types'
import { BloomreachOutboxWriterService } from './bloomreach-outbox-writer.service'
import { nowUnixSeconds } from './bloomreach-payload.builder'

@Injectable()
export class BloomreachOutboxService {
  constructor(
    private readonly outboxWriter: BloomreachOutboxWriterService,
    private readonly errorFactoryService: ErrorFactoryService,
    private readonly baConfigService: BaConfigService,
    private readonly logger: LineLoggerService
  ) {}

  async trackCustomer(externalId: string, phoneNumber?: string): Promise<void> {
    if (this.baConfigService.bloomreach.integrationState !== 'ACTIVE') {
      return
    }

    await this.queueOrLogFailure(
      async () => {
        await this.outboxWriter.queueCustomerCommand(externalId, phoneNumber)
        this.logger.debug(`Queued customers command for ${externalId}`)
      },
      'Failed to queue customer tracking',
      { externalId, hasPhoneNumber: !!phoneNumber }
    )
  }

  /**
   * Track a set of consent records ({@link Consent}) for a customer as Bloomreach consent events.
   */
  async trackConsents(
    consents: Consent[],
    externalId: string | null,
    userId?: string,
    isLegalPerson?: boolean
  ): Promise<void> {
    return this.trackConsentsInternal(consents, externalId, userId, isLegalPerson, false)
  }

  /**
   * `terminal` is only ever set by {@link anonymizeCustomer} so it is kept out
   * of {@link trackConsents}'s public signature.
   */
  private async trackConsentsInternal(
    consents: Consent[],
    externalId: string | null,
    userId: string | undefined,
    isLegalPerson: boolean | undefined,
    terminal: boolean
  ): Promise<void> {
    if (this.baConfigService.bloomreach.integrationState !== 'ACTIVE') {
      return
    }

    const userType =
      isLegalPerson === true ? 'legal_person' : isLegalPerson === false ? 'user' : 'unknown'

    if (!externalId) {
      this.logger.error(
        this.errorFactoryService.InternalServerErrorException({
          errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
          message: `No externalId for ${userType}, skipping trackConsents`,
          console: { userId, userType },
        })
      )
      return
    }

    await this.queueOrLogFailure(
      async () => {
        await this.outboxWriter.queueConsentEvents(consents, externalId, terminal)
        this.logger.debug(`Queued ${consents.length} consent events for ${userType} ${externalId}`)
      },
      'Failed to queue consent events',
      { externalId, userId, userType, eventCount: consents.length }
    )
  }

  /**
   * Track that the customer's identity verification was revoked.
   *
   * Bloomreach should set/reset its attributes in a scenario based on this event.
   */
  async trackUnverification(
    externalId: string,
    reason: BloomreachUnverificationReasonEnum
  ): Promise<void> {
    if (this.baConfigService.bloomreach.integrationState !== 'ACTIVE') {
      return
    }

    await this.queueOrLogFailure(
      async () => {
        await this.outboxWriter.queueUnverificationEvent(externalId, reason)
        this.logger.debug(`Queued unverification event for ${externalId}`)
      },
      'Failed to queue unverification event',
      { externalId, reason }
    )
  }

  async anonymizeCustomer(externalId: string): Promise<void> {
    if (this.baConfigService.bloomreach.integrationState !== 'ACTIVE') {
      return
    }

    // Unify the anonymization commands timestamps.
    const anonymizedAt = nowUnixSeconds()

    await this.trackConsentsInternal(
      [
        { consentType: ConsentEnum.MARKETING, isGranted: false, timestamp: anonymizedAt },
        { consentType: ConsentEnum.GENERAL, isGranted: false, timestamp: anonymizedAt },
      ],
      externalId,
      undefined,
      undefined,
      true
    )

    await this.queueOrLogFailure(
      async () => {
        await this.outboxWriter.queueAnonymizeCommand(externalId, anonymizedAt)
        this.logger.debug(`Queued anonymize commands for ${externalId}`)
      },
      'Failed to queue anonymize commands',
      { externalId }
    )
  }

  /** Logs a failure to queue instead of throwing, so Bloomreach tracking never breaks the caller. */
  private async queueOrLogFailure(
    queue: () => Promise<void>,
    failureMessage: string,
    logContext: Record<string, unknown>
  ): Promise<void> {
    try {
      await queue()
    } catch (error) {
      this.logger.error(
        this.errorFactoryService.InternalServerErrorException({
          errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
          message: failureMessage,
          console: logContext,
          error,
        })
      )
    }
  }
}
