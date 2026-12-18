import { ErrorFactoryService, LineLoggerService } from '@bratislava/log-nest'
import { createMock } from '@golevelup/ts-vitest'
import { Test, TestingModule } from '@nestjs/testing'
import type { Mock, Mocked } from 'vitest'

import prismaMock from '../../../../../test/singleton'
import { cognitoUserDataFactory } from '../../../../__tests__/factories/cognitoUserData.factory'
import { userFactory } from '../../../../__tests__/factories/user.factory'
import { expectObjectContaining } from '../../../../__tests__/matchers'
import { BloomreachOutboxService } from '../../../../bloomreach/bloomreach-outbox.service'
import { User } from '../../../../generated/prisma/client'
import { ConsentEnum, DeliveryMethodUserPreferenceEnum } from '../../../../generated/prisma/enums'
import { PrismaService } from '../../../../prisma/prisma.service'
import alertReporting from '../../../../utils/constants/error.alerts'
import { UserIdentitySubservice } from '../../../../utils/subservices/user-identity.subservice'
import { UserDataSubservice } from '../user-data.subservice'

describe('UserDataSubservice', () => {
  let service: UserDataSubservice
  let bloomreach: Mocked<BloomreachOutboxService>

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LineLoggerService,
        UserDataSubservice,
        { provide: PrismaService, useValue: prismaMock },
        {
          provide: BloomreachOutboxService,
          useValue: createMock<BloomreachOutboxService>(),
        },
        { provide: ErrorFactoryService, useValue: new ErrorFactoryService({ alertReporting }) },
        {
          provide: UserIdentitySubservice,
          useValue: createMock<UserIdentitySubservice>(),
        },
      ],
    }).compile()

    service = module.get<UserDataSubservice>(UserDataSubservice)
    bloomreach = module.get(BloomreachOutboxService)

    // Make $transaction execute its callback with the prisma mock so the upsert
    // calls below are routed through the same mocked client we assert against.
    ;(prismaMock.$transaction as Mock).mockImplementation(async (fn: unknown) => {
      if (typeof fn === 'function') {
        return (fn as (tx: typeof prismaMock) => unknown)(prismaMock)
      }
      return Promise.all(fn as Promise<unknown>[])
    })
  })

  describe('setUserConsents', () => {
    it('should be a no-op when consents array is empty', async () => {
      await service.setUserConsents('user-id', 'external-id', [])

      expect(prismaMock.$transaction).not.toHaveBeenCalled()
      expect(prismaMock.userConsents.upsert).not.toHaveBeenCalled()
      expect(bloomreach.trackConsents).not.toHaveBeenCalled()
    })

    it('should upsert each consent and forward them to Bloomreach', async () => {
      const consents = [
        { consentType: ConsentEnum.MARKETING, isGranted: true },
        { consentType: ConsentEnum.GENERAL, isGranted: false },
      ]

      await service.setUserConsents('user-id', 'external-id', consents)

      expect(prismaMock.$transaction).toHaveBeenCalledTimes(1)
      expect(prismaMock.userConsents.upsert).toHaveBeenCalledTimes(2)
      expect(prismaMock.userConsents.upsert).toHaveBeenCalledWith({
        where: {
          userId_consentType: { userId: 'user-id', consentType: ConsentEnum.MARKETING },
        },
        update: { isGranted: true },
        create: { userId: 'user-id', consentType: ConsentEnum.MARKETING, isGranted: true },
      })
      expect(prismaMock.userConsents.upsert).toHaveBeenCalledWith({
        where: {
          userId_consentType: { userId: 'user-id', consentType: ConsentEnum.GENERAL },
        },
        update: { isGranted: false },
        create: { userId: 'user-id', consentType: ConsentEnum.GENERAL, isGranted: false },
      })

      expect(bloomreach.trackConsents).toHaveBeenCalledWith(
        consents,
        'external-id',
        'user-id',
        false
      )
    })

    it('should not call Bloomreach if the transaction throws', async () => {
      const dbError = new Error('db down')
      ;(prismaMock.$transaction as Mock).mockRejectedValueOnce(dbError)

      await expect(
        service.setUserConsents('user-id', 'external-id', [
          { consentType: ConsentEnum.MARKETING, isGranted: true },
        ])
      ).rejects.toBe(dbError)

      expect(bloomreach.trackConsents).not.toHaveBeenCalled()
    })
  })

  describe('setLegalPersonConsents', () => {
    it('should be a no-op when consents array is empty', async () => {
      await service.setLegalPersonConsents('legal-person-id', 'external-id', [])

      expect(prismaMock.$transaction).not.toHaveBeenCalled()
      expect(prismaMock.legalPersonConsents.upsert).not.toHaveBeenCalled()
      expect(bloomreach.trackConsents).not.toHaveBeenCalled()
    })

    it('should upsert each consent and forward them to Bloomreach as legal person', async () => {
      const consents = [
        { consentType: ConsentEnum.MARKETING, isGranted: false },
        { consentType: ConsentEnum.GENERAL, isGranted: true },
      ]

      await service.setLegalPersonConsents('legal-person-id', 'external-id', consents)

      expect(prismaMock.$transaction).toHaveBeenCalledTimes(1)
      expect(prismaMock.legalPersonConsents.upsert).toHaveBeenCalledTimes(2)
      expect(prismaMock.legalPersonConsents.upsert).toHaveBeenCalledWith({
        where: {
          legalPersonId_consentType: {
            legalPersonId: 'legal-person-id',
            consentType: ConsentEnum.MARKETING,
          },
        },
        update: { isGranted: false },
        create: {
          legalPersonId: 'legal-person-id',
          consentType: ConsentEnum.MARKETING,
          isGranted: false,
        },
      })
      expect(prismaMock.legalPersonConsents.upsert).toHaveBeenCalledWith({
        where: {
          legalPersonId_consentType: {
            legalPersonId: 'legal-person-id',
            consentType: ConsentEnum.GENERAL,
          },
        },
        update: { isGranted: true },
        create: {
          legalPersonId: 'legal-person-id',
          consentType: ConsentEnum.GENERAL,
          isGranted: true,
        },
      })

      expect(bloomreach.trackConsents).toHaveBeenCalledWith(
        consents,
        'external-id',
        'legal-person-id',
        true
      )
    })

    it('should not call Bloomreach if the transaction throws', async () => {
      const dbError = new Error('db down')
      ;(prismaMock.$transaction as Mock).mockRejectedValueOnce(dbError)

      await expect(
        service.setLegalPersonConsents('legal-person-id', 'external-id', [
          { consentType: ConsentEnum.MARKETING, isGranted: true },
        ])
      ).rejects.toBe(dbError)

      expect(bloomreach.trackConsents).not.toHaveBeenCalled()
    })
  })

  describe('setDeliveryMethodPreference', () => {
    it('should update the user and track the customer in Bloomreach', async () => {
      await service.setDeliveryMethodPreference(
        'cognito-sub-id',
        DeliveryMethodUserPreferenceEnum.CITY_ACCOUNT
      )

      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { externalId: 'cognito-sub-id' },
        data: { taxDeliveryMethod: DeliveryMethodUserPreferenceEnum.CITY_ACCOUNT },
      })
      expect(bloomreach.trackCustomer).toHaveBeenCalledWith('cognito-sub-id')
    })

    it('should not call Bloomreach if the prisma update throws', async () => {
      const dbError = new Error('db down')
      ;(prismaMock.user.update as Mock).mockRejectedValueOnce(dbError)

      await expect(
        service.setDeliveryMethodPreference(
          'cognito-sub-id',
          DeliveryMethodUserPreferenceEnum.CITY_ACCOUNT
        )
      ).rejects.toBe(dbError)

      expect(bloomreach.trackCustomer).not.toHaveBeenCalled()
    })
  })

  describe('upsertUser', () => {
    const cognitoUserData = cognitoUserDataFactory({
      idUser: 'own-sub',
      email: 'new@example.com',
    })
    const ownUser = userFactory({ id: 'own-id', externalId: 'own-sub', email: 'old@example.com' })
    const staleUser = userFactory({
      id: 'stale-id',
      externalId: 'old-sub',
      email: 'new@example.com',
    })

    const mockRows = (rows: { byExternalId: User | null; byEmail: User | null }) => {
      ;(prismaMock.user.findUnique as Mock).mockImplementation(
        async ({ where }: { where: { externalId?: string; email?: string } }) =>
          Promise.resolve(where.externalId ? rows.byExternalId : rows.byEmail)
      )
      ;(prismaMock.user.update as Mock).mockImplementation(
        async ({ where, data }: { where: { id: string }; data: Partial<User> }) =>
          Promise.resolve({ ...(where.id === ownUser.id ? ownUser : staleUser), ...data })
      )
      prismaMock.user.create.mockResolvedValue(userFactory({ id: 'new-id' }))
    }

    it("should update the account's own row and remove the email from a stale row", async () => {
      mockRows({ byExternalId: ownUser, byEmail: staleUser })

      const result = await service.upsertUser(cognitoUserData)

      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { id: staleUser.id },
        data: { email: null },
      })
      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { id: ownUser.id },
        data: expectObjectContaining({ externalId: 'own-sub', email: 'new@example.com' }),
      })
      expect(prismaMock.user.create).not.toHaveBeenCalled()
      expect(result.id).toBe(ownUser.id)
    })

    it('should create a row instead of taking over the row with the same email', async () => {
      mockRows({ byExternalId: null, byEmail: staleUser })

      const result = await service.upsertUser(cognitoUserData)

      expect(prismaMock.user.update).toHaveBeenCalledTimes(1)
      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { id: staleUser.id },
        data: { email: null },
      })
      expect(prismaMock.user.create).toHaveBeenCalledWith({
        data: expectObjectContaining({ externalId: 'own-sub', email: 'new@example.com' }),
      })
      expect(prismaMock.user.update).not.toHaveBeenCalled()
      expect(result.id).toBe('new-id')
    })
  })
})
