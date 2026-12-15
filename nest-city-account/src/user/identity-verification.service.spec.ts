import { ErrorFactoryService, LineLoggerService } from '@bratislava/log-nest'
import { createMock } from '@golevelup/ts-vitest'
import { Test, TestingModule } from '@nestjs/testing'
import type { Mocked } from 'vitest'

import prismaMock from '../../test/singleton'
import { expectObjectContaining } from '../__tests__/matchers'
import {
  CognitoUserAttributesTierEnum,
  IdentityVerificationMethodEnum,
} from '../generated/prisma/enums'
import { PrismaService } from '../prisma/prisma.service'
import { CognitoUserAccountTypesEnum } from '../utils/global-dtos/cognito.dto'
import { CognitoSubservice } from '../utils/subservices/cognito.subservice'
import { IdentityVerificationService } from './identity-verification.service'
import { IdentityVerificationRevokeReasonEnum } from './identity-verification.types'

type UserRow = Awaited<ReturnType<typeof prismaMock.user.findUnique>>
type LegalPersonRow = Awaited<ReturnType<typeof prismaMock.legalPerson.findUnique>>
type VerificationRows = Awaited<ReturnType<typeof prismaMock.identityVerification.findMany>>

const EXTERNAL_ID = 'external-id'

const mockUser = (
  cognitoTier: CognitoUserAttributesTierEnum | null,
  birthNumber: string | null = '0101010000'
) => {
  prismaMock.legalPerson.findUnique.mockResolvedValue(null)
  prismaMock.user.findUnique.mockResolvedValue({
    id: 'user-id',
    cognitoTier,
    birthNumber,
  } as UserRow)
}

const mockActiveMethods = (...methods: IdentityVerificationMethodEnum[]) => {
  prismaMock.identityVerification.findMany.mockResolvedValue(
    methods.map((method) => ({ method })) as VerificationRows
  )
}

describe('IdentityVerificationService', () => {
  let service: IdentityVerificationService
  let cognitoSubservice: Mocked<CognitoSubservice>

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IdentityVerificationService,
        LineLoggerService,
        ErrorFactoryService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: CognitoSubservice, useValue: createMock<CognitoSubservice>() },
      ],
    }).compile()

    service = module.get(IdentityVerificationService)
    cognitoSubservice = module.get(CognitoSubservice)

    prismaMock.$transaction.mockImplementation(async (fn) => fn(prismaMock))
  })

  describe('getIdentity', () => {
    it('should take the account type from the database, not from Cognito', async () => {
      mockUser(CognitoUserAttributesTierEnum.NEW)
      prismaMock.legalPerson.findUnique.mockResolvedValue({
        id: 'legal-person-id',
        cognitoTier: CognitoUserAttributesTierEnum.EID,
        ico: '12345678',
        birthNumber: '0101010000',
      } as LegalPersonRow)
      mockActiveMethods(IdentityVerificationMethodEnum.EID)

      const result = await service.getIdentity(
        EXTERNAL_ID,
        CognitoUserAccountTypesEnum.PHYSICAL_ENTITY
      )

      expect(result).toEqual({
        accountType: CognitoUserAccountTypesEnum.LEGAL_ENTITY,
        tier: CognitoUserAttributesTierEnum.EID,
      })
    })

    it('should return the strongest active verification', async () => {
      mockUser(CognitoUserAttributesTierEnum.EID)
      mockActiveMethods(IdentityVerificationMethodEnum.MANUAL, IdentityVerificationMethodEnum.EID)

      const result = await service.getIdentity(
        EXTERNAL_ID,
        CognitoUserAccountTypesEnum.LEGAL_ENTITY
      )

      expect(result).toEqual({
        accountType: CognitoUserAccountTypesEnum.PHYSICAL_ENTITY,
        tier: CognitoUserAttributesTierEnum.EID,
      })
    })

    it('should return the cached process state of an account with no active verification', async () => {
      mockUser(CognitoUserAttributesTierEnum.QUEUE_IDENTITY_CARD, null)
      mockActiveMethods()

      const result = await service.getIdentity(
        EXTERNAL_ID,
        CognitoUserAccountTypesEnum.PHYSICAL_ENTITY
      )

      expect(result.tier).toBe(CognitoUserAttributesTierEnum.QUEUE_IDENTITY_CARD)
    })

    it('should not trust a verified tier in the cache without an active verification', async () => {
      mockUser(CognitoUserAttributesTierEnum.IDENTITY_CARD)
      // Revoked, but the cache wasn't synced.
      mockActiveMethods()

      const result = await service.getIdentity(
        EXTERNAL_ID,
        CognitoUserAccountTypesEnum.PHYSICAL_ENTITY
      )

      expect(result.tier).toBe(CognitoUserAttributesTierEnum.NEW)
      expect(cognitoSubservice.getDataFromCognito).not.toHaveBeenCalled()
    })

    it('should not count active verifications of an account whose birth number was removed', async () => {
      mockUser(CognitoUserAttributesTierEnum.NEW, null)
      mockActiveMethods(IdentityVerificationMethodEnum.EID)

      const result = await service.getIdentity(
        EXTERNAL_ID,
        CognitoUserAccountTypesEnum.PHYSICAL_ENTITY
      )

      expect(result.tier).toBe(CognitoUserAttributesTierEnum.NEW)
    })
  })

  describe('recordVerification', () => {
    it('should keep EID when an ID card verification arrives later', async () => {
      mockUser(CognitoUserAttributesTierEnum.EID)
      mockActiveMethods(
        IdentityVerificationMethodEnum.EID,
        IdentityVerificationMethodEnum.IDENTITY_CARD
      )

      const tier = await service.recordVerification(
        EXTERNAL_ID,
        IdentityVerificationMethodEnum.IDENTITY_CARD
      )

      expect(tier).toBe(CognitoUserAttributesTierEnum.EID)
      expect(cognitoSubservice.changeTier).toHaveBeenCalledWith(
        EXTERNAL_ID,
        CognitoUserAttributesTierEnum.EID
      )
      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { id: 'user-id' },
        data: { cognitoTier: CognitoUserAttributesTierEnum.EID },
      })
    })
  })

  describe('setUnverifiedTier', () => {
    it('should not lower the tier of a verified account', async () => {
      mockUser(CognitoUserAttributesTierEnum.EID)
      mockActiveMethods(IdentityVerificationMethodEnum.EID)

      const tier = await service.setUnverifiedTier(
        EXTERNAL_ID,
        CognitoUserAttributesTierEnum.NOT_VERIFIED_IDENTITY_CARD
      )

      expect(tier).toBe(CognitoUserAttributesTierEnum.EID)
      expect(cognitoSubservice.changeTier).toHaveBeenCalledWith(
        EXTERNAL_ID,
        CognitoUserAttributesTierEnum.EID
      )
    })

    it('should set the state of an account with no verification', async () => {
      mockUser(CognitoUserAttributesTierEnum.NEW, null)
      mockActiveMethods()

      const tier = await service.setUnverifiedTier(
        EXTERNAL_ID,
        CognitoUserAttributesTierEnum.QUEUE_IDENTITY_CARD
      )

      expect(tier).toBe(CognitoUserAttributesTierEnum.QUEUE_IDENTITY_CARD)
    })

    it('should write only Cognito for an account not in the database', async () => {
      prismaMock.legalPerson.findUnique.mockResolvedValue(null)
      prismaMock.user.findUnique.mockResolvedValue(null)

      const tier = await service.setUnverifiedTier(
        EXTERNAL_ID,
        CognitoUserAttributesTierEnum.NOT_VERIFIED_IDENTITY_CARD
      )

      expect(tier).toBe(CognitoUserAttributesTierEnum.NOT_VERIFIED_IDENTITY_CARD)
      expect(prismaMock.user.update).not.toHaveBeenCalled()
      expect(cognitoSubservice.changeTier).toHaveBeenCalledWith(
        EXTERNAL_ID,
        CognitoUserAttributesTierEnum.NOT_VERIFIED_IDENTITY_CARD
      )
    })
  })

  describe('revokeVerifications', () => {
    it('should revoke the active verifications and set NEW', async () => {
      mockUser(CognitoUserAttributesTierEnum.EID)
      mockActiveMethods()

      const tier = await service.revokeVerifications(
        EXTERNAL_ID,
        IdentityVerificationRevokeReasonEnum.ACCOUNT_DEACTIVATED
      )

      expect(tier).toBe(CognitoUserAttributesTierEnum.NEW)
      expect(prismaMock.identityVerification.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-id', revokedAt: null },
        data: expectObjectContaining({
          revokedReason: IdentityVerificationRevokeReasonEnum.ACCOUNT_DEACTIVATED,
        }),
      })
      expect(cognitoSubservice.changeTier).toHaveBeenCalledWith(
        EXTERNAL_ID,
        CognitoUserAttributesTierEnum.NEW
      )
    })
  })
})
