import { ErrorFactoryService, LineLoggerService } from '@bratislava/log-nest'
import { createMock } from '@golevelup/ts-vitest'
import { Test, TestingModule } from '@nestjs/testing'
import type { Mocked } from 'vitest'

import prismaMock from '../../test/singleton'
import { UnverifySkipReasonEnum } from '../admin/dtos/responses.admin.dto'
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
import { UnverifyCandidate, UserUnverificationService } from './user-unverification.service'

const candidateFactory = (overrides: Partial<UnverifyCandidate> = {}): UnverifyCandidate => ({
  id: 'user-id',
  externalId: 'external-id',
  birthNumber: '0101010000',
  taxDeliveryMethod: null,
  taxDeliveryMethodAtLockDate: null,
  physicalEntityId: 'physical-entity-id',
  hasUri: true,
  hasIamRejection: false,
  ...overrides,
})

describe('UserUnverificationService', () => {
  let service: UserUnverificationService
  let cognitoSubservice: Mocked<CognitoSubservice>
  let norisDeliveryMethodService: Mocked<NorisDeliveryMethodService>
  let bloomreachOutboxService: Mocked<BloomreachOutboxService>

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserUnverificationService,
        LineLoggerService,
        ErrorFactoryService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: CognitoSubservice, useValue: createMock<CognitoSubservice>() },
        {
          provide: NorisDeliveryMethodService,
          useValue: createMock<NorisDeliveryMethodService>(),
        },
        { provide: BloomreachOutboxService, useValue: createMock<BloomreachOutboxService>() },
      ],
    }).compile()

    service = module.get(UserUnverificationService)
    cognitoSubservice = module.get(CognitoSubservice)
    norisDeliveryMethodService = module.get(NorisDeliveryMethodService)
    bloomreachOutboxService = module.get(BloomreachOutboxService)

    prismaMock.$transaction.mockImplementation(async (fn) => fn(prismaMock))
  })

  describe('unverifyUsersWithFailingEdeskUpdate', () => {
    it('should only report candidates and change nothing in a dry run', async () => {
      prismaMock.$queryRaw.mockResolvedValue([
        candidateFactory({
          externalId: 'a',
          taxDeliveryMethod: DeliveryMethodUserPreferenceEnum.CITY_ACCOUNT,
          taxDeliveryMethodAtLockDate: DeliveryMethodEnum.CITY_ACCOUNT,
        }),
        candidateFactory({ externalId: 'b', hasUri: false, hasIamRejection: true }),
      ])

      const result = await service.unverifyUsersWithFailingEdeskUpdate({})

      expect(result).toEqual({
        dryRun: true,
        eligible: ['a', 'b'],
        stats: {
          withUri: 1,
          withoutUri: 1,
          iamRejected: 1,
          cityAccountPreference: 1,
          cityAccountLocked: 1,
        },
        skipped: [],
        failed: [],
        nextAfterUserId: undefined,
      })
      expect(prismaMock.$transaction).not.toHaveBeenCalled()
      expect(norisDeliveryMethodService.removeDeliveryMethodsFromNoris).not.toHaveBeenCalled()
      expect(cognitoSubservice.changeTier).not.toHaveBeenCalled()
      expect(bloomreachOutboxService.trackUnverification).not.toHaveBeenCalled()
    })

    it('should unverify the user everywhere', async () => {
      prismaMock.$queryRaw.mockResolvedValue([candidateFactory()])

      const result = await service.unverifyUsersWithFailingEdeskUpdate({ dryRun: false })

      expect(result.eligible).toEqual(['external-id'])
      expect(norisDeliveryMethodService.removeDeliveryMethodsFromNoris).toHaveBeenCalledWith(
        '0101010000'
      )
      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { id: 'user-id' },
        data: {
          birthNumber: null,
          ifo: null,
          cognitoTier: CognitoUserAttributesTierEnum.NEW,
          taxDeliveryMethod: null,
          taxDeliveryMethodAtLockDate: null,
          taxDeliveryMethodCityAccountLockDate: null,
          lastTaxDeliveryMethodsUpdateYear: null,
          userIdCardVerify: { deleteMany: {} },
        },
      })
      expect(prismaMock.physicalEntity.update).toHaveBeenCalledWith({
        where: { id: 'physical-entity-id' },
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
      expect(prismaMock.identityLookupRejection.deleteMany).toHaveBeenCalledWith({
        where: { physicalEntityId: 'physical-entity-id' },
      })
      expect(prismaMock.physicalEntity.delete).not.toHaveBeenCalled()
      expect(cognitoSubservice.changeTier).toHaveBeenCalledWith(
        'external-id',
        CognitoUserAttributesTierEnum.NEW
      )
      expect(bloomreachOutboxService.trackCustomer).toHaveBeenCalledWith('external-id')
      expect(bloomreachOutboxService.trackUnverification).toHaveBeenCalledWith(
        'external-id',
        BloomreachUnverificationReasonEnum.IAM_NOT_FOUND
      )
    })

    it('should call Noris and then Cognito after the database changes, before tracking', async () => {
      prismaMock.$queryRaw.mockResolvedValue([candidateFactory()])
      await service.unverifyUsersWithFailingEdeskUpdate({ dryRun: false })

      const [databaseOrder] = prismaMock.identityLookupRejection.deleteMany.mock.invocationCallOrder
      const [norisOrder] =
        norisDeliveryMethodService.removeDeliveryMethodsFromNoris.mock.invocationCallOrder
      const [cognitoOrder] = cognitoSubservice.changeTier.mock.invocationCallOrder
      const [transactionOrder] = prismaMock.$transaction.mock.invocationCallOrder
      const [bloomreachOrder] = bloomreachOutboxService.trackCustomer.mock.invocationCallOrder
      expect(transactionOrder).toBeLessThan(databaseOrder)
      expect(databaseOrder).toBeLessThan(norisOrder)
      expect(norisOrder).toBeLessThan(cognitoOrder)
      expect(cognitoOrder).toBeLessThan(bloomreachOrder)
    })

    it('should report the user as failed without tracking when removing the delivery method from Noris fails', async () => {
      prismaMock.$queryRaw.mockResolvedValue([candidateFactory()])
      norisDeliveryMethodService.removeDeliveryMethodsFromNoris.mockRejectedValue(
        new Error('Noris is down')
      )

      const result = await service.unverifyUsersWithFailingEdeskUpdate({ dryRun: false })

      expect(result.failed).toEqual(['external-id'])
      expect(result.eligible).toEqual([])
      expect(cognitoSubservice.changeTier).not.toHaveBeenCalled()
      expect(bloomreachOutboxService.trackUnverification).not.toHaveBeenCalled()
    })

    it('should continue with the next user when one fails', async () => {
      prismaMock.$queryRaw.mockResolvedValue([
        candidateFactory({ id: 'user-1', externalId: 'a' }),
        candidateFactory({ id: 'user-2', externalId: 'b' }),
      ])
      cognitoSubservice.changeTier.mockRejectedValueOnce(new Error('Cognito error'))

      const result = await service.unverifyUsersWithFailingEdeskUpdate({ dryRun: false })

      expect(result.failed).toEqual(['a'])
      expect(result.eligible).toEqual(['b'])
    })

    it('should select by the default fail count', async () => {
      prismaMock.$queryRaw.mockResolvedValue([])

      await service.unverifyUsersWithFailingEdeskUpdate({})

      // Tagged template call: the template strings, then the interpolated values.
      expect(prismaMock.$queryRaw.mock.calls[0]).toContain(7)
    })

    it('should select by the IDENTITY_CARD tier in the database', async () => {
      prismaMock.$queryRaw.mockResolvedValue([])

      await service.unverifyUsersWithFailingEdeskUpdate({})

      const [templateStrings, ...values] = prismaMock.$queryRaw.mock.calls[0] as [
        TemplateStringsArray,
        ...unknown[],
      ]
      expect(templateStrings.join('')).toContain('u."cognitoTier" =')
      expect(values).toContain(CognitoUserAttributesTierEnum.IDENTITY_CARD)
    })

    it('should skip users without a birth number', async () => {
      prismaMock.$queryRaw.mockResolvedValue([candidateFactory({ birthNumber: null })])

      const result = await service.unverifyUsersWithFailingEdeskUpdate({ dryRun: false })

      expect(result.skipped).toEqual([
        { externalId: 'external-id', reason: UnverifySkipReasonEnum.MISSING_BIRTH_NUMBER },
      ])
      expect(result.eligible).toEqual([])
      expect(prismaMock.$transaction).not.toHaveBeenCalled()
    })

    it('should also select users rejected by the IAM lookup', async () => {
      prismaMock.$queryRaw.mockResolvedValue([])

      await service.unverifyUsersWithFailingEdeskUpdate({})

      const [templateStrings] = prismaMock.$queryRaw.mock.calls[0] as [TemplateStringsArray]
      expect(templateStrings.join('')).toContain('OR ilr."id" IS NOT NULL')
    })

    it('should select by the given fail count', async () => {
      prismaMock.$queryRaw.mockResolvedValue([])

      await service.unverifyUsersWithFailingEdeskUpdate({ minFailCount: 3 })

      // Tagged template call: the template strings, then the interpolated values.
      expect(prismaMock.$queryRaw.mock.calls[0]).toContain(3)
    })

    it('should return the last checked candidate id when there are more candidates', async () => {
      prismaMock.$queryRaw.mockResolvedValue([
        candidateFactory({ id: 'user-1', externalId: 'a' }),
        candidateFactory({ id: 'user-2', externalId: 'b' }),
        candidateFactory({ id: 'user-3', externalId: 'c' }),
      ])

      const result = await service.unverifyUsersWithFailingEdeskUpdate({ limit: 2 })

      // Selects one extra row to know whether another page exists.
      expect(prismaMock.$queryRaw.mock.calls[0]).toContain(3)
      expect(result.eligible).toEqual(['a', 'b'])
      expect(result.nextAfterUserId).toBe('user-2')
    })

    it('should not return a cursor when exactly the limit of candidates is left', async () => {
      prismaMock.$queryRaw.mockResolvedValue([
        candidateFactory({ id: 'user-1', externalId: 'a' }),
        candidateFactory({ id: 'user-2', externalId: 'b' }),
      ])

      const result = await service.unverifyUsersWithFailingEdeskUpdate({ limit: 2 })

      expect(result.nextAfterUserId).toBeUndefined()
    })
  })
})
