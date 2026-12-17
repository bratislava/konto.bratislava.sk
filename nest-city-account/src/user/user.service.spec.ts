import { ErrorFactoryService, LineLoggerService } from '@bratislava/log-nest'
import { createMock } from '@golevelup/ts-vitest'
import { HttpStatus } from '@nestjs/common'
import { Test, TestingModule } from '@nestjs/testing'
import type { Mocked, MockedFunction } from 'vitest'

import prismaMock from '../../test/singleton'
import { cognitoUserDataWithTierFactory } from '../__tests__/factories/cognitoUserData.factory'
import { userFactory } from '../__tests__/factories/user.factory'
import { expectObjectContaining } from '../__tests__/matchers'
import { AdminErrorsEnum, AdminErrorsResponseEnum } from '../admin/admin.errors.enum'
import { BloomreachOutboxService } from '../bloomreach/bloomreach-outbox.service'
import {
  ConsentEnum,
  DeliveryMethodEnum,
  DeliveryMethodUserPreferenceEnum,
} from '../generated/prisma/enums'
import { IdentityVerificationService } from '../identity-verification/identity-verification.service'
import { NorisDeliveryMethodService } from '../noris/services/noris-delivery-method.service'
import { PrismaService } from '../prisma/prisma.service'
import alertReporting from '../utils/constants/error.alerts'
import { getTaxDeadlineDate } from '../utils/constants/tax-deadline'
import {
  CognitoUserAccountTypesEnum,
  CognitoUserAttributesEnum,
} from '../utils/global-dtos/cognito.dto'
import { CognitoSubservice } from '../utils/subservices/cognito.subservice'
import { UserErrorsEnum, UserErrorsResponseEnum } from './user.error.enum'
import { UserService } from './user.service'
import { UserDataSubservice } from './utils/subservice/user-data.subservice'

vi.mock('../utils/constants/tax-deadline')

describe('UserService', () => {
  let service: UserService
  let userDataSubservice: Mocked<UserDataSubservice>

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LineLoggerService,
        UserService,
        {
          provide: IdentityVerificationService,
          useValue: createMock<IdentityVerificationService>(),
        },
        {
          provide: UserDataSubservice,
          useValue: createMock<UserDataSubservice>(),
        },
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
        { provide: ErrorFactoryService, useValue: new ErrorFactoryService({ alertReporting }) },
        {
          provide: BloomreachOutboxService,
          useValue: createMock<BloomreachOutboxService>(),
        },
        {
          provide: CognitoSubservice,
          useValue: createMock<CognitoSubservice>(),
        },
        {
          provide: NorisDeliveryMethodService,
          useValue: createMock<NorisDeliveryMethodService>(),
        },
      ],
    }).compile()

    service = module.get<UserService>(UserService)
    userDataSubservice = module.get(UserDataSubservice)
  })

  describe('hasChangedDeliveryMethodAfterDeadline', () => {
    const mockGetTaxDeadlineDate = getTaxDeadlineDate as MockedFunction<typeof getTaxDeadlineDate>
    const userId = 'test-user-id'

    beforeEach(() => {
      mockGetTaxDeadlineDate.mockReturnValue(new Date('2026-03-01'))
      vi.useFakeTimers().setSystemTime(new Date('2026-10-01')) // After the tax deadline
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('should return false when now is before the tax deadline', async () => {
      vi.useFakeTimers().setSystemTime(new Date('2026-01-01'))
      const result = await service['hasChangedDeliveryMethodAfterDeadline'](userId)
      expect(result).toBe(false)
      expect(userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates).not.toHaveBeenCalled()
    })

    it('should return true when user has no delivery method set at lock date, but selected CITY_ACCOUNT', async () => {
      userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates.mockResolvedValue({
        active: { deliveryMethod: DeliveryMethodEnum.CITY_ACCOUNT },
        locked: undefined,
      })
      const result = await service['hasChangedDeliveryMethodAfterDeadline'](userId)
      expect(result).toBe(true)
      expect(userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates).toHaveBeenCalledWith({
        id: userId,
      })
    })

    it('should return false when user has no delivery method set at lock date, but selected POSTAL', async () => {
      userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates.mockResolvedValue({
        active: { deliveryMethod: DeliveryMethodEnum.POSTAL },
        locked: undefined,
      })
      const result = await service['hasChangedDeliveryMethodAfterDeadline'](userId)
      expect(result).toBe(false)
      expect(userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates).toHaveBeenCalledWith({
        id: userId,
      })
    })
    ;[DeliveryMethodEnum.CITY_ACCOUNT, DeliveryMethodEnum.POSTAL].forEach((deliveryMethod) => {
      it(`should return false when user has the same delivery method set at lock date: ${deliveryMethod}`, async () => {
        userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates.mockResolvedValue({
          active: { deliveryMethod },
          locked: { deliveryMethod },
        })
        const result = await service['hasChangedDeliveryMethodAfterDeadline'](userId)
        expect(result).toBe(false)
        expect(userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates).toHaveBeenCalledWith({
          id: userId,
        })
      })

      it(`should return false when user has EDESK as active delivery method and ${deliveryMethod} at lock date`, async () => {
        userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates.mockResolvedValue({
          active: { deliveryMethod: DeliveryMethodEnum.EDESK },
          locked: { deliveryMethod },
        })
        const result = await service['hasChangedDeliveryMethodAfterDeadline'](userId)
        expect(result).toBe(false)
        expect(userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates).toHaveBeenCalledWith({
          id: userId,
        })
      })
    })

    it('should return false when user has no active delivery method and no locked delivery method', async () => {
      userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates.mockResolvedValue({
        active: undefined,
        locked: undefined,
      })
      const result = await service['hasChangedDeliveryMethodAfterDeadline'](userId)
      expect(result).toBe(false)
      expect(userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates).toHaveBeenCalledWith({
        id: userId,
      })
    })

    it('should return false when user has EDESK as active delivery method', async () => {
      userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates.mockResolvedValue({
        active: { deliveryMethod: DeliveryMethodEnum.EDESK },
        locked: undefined,
      })
      const result = await service['hasChangedDeliveryMethodAfterDeadline'](userId)
      expect(result).toBe(false)
      expect(userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates).toHaveBeenCalledWith({
        id: userId,
      })
    })

    it('should return true when user has CITY_ACCOUNT set at lock date and different delivery method', async () => {
      userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates.mockResolvedValue({
        active: { deliveryMethod: DeliveryMethodEnum.POSTAL },
        locked: { deliveryMethod: DeliveryMethodEnum.CITY_ACCOUNT },
      })
      const result = await service['hasChangedDeliveryMethodAfterDeadline'](userId)
      expect(result).toBe(true)
      expect(userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates).toHaveBeenCalledWith({
        id: userId,
      })
    })

    it('should return true when user has POSTAL set at lock date and different delivery method', async () => {
      userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates.mockResolvedValue({
        active: { deliveryMethod: DeliveryMethodEnum.CITY_ACCOUNT },
        locked: { deliveryMethod: DeliveryMethodEnum.POSTAL },
      })
      const result = await service['hasChangedDeliveryMethodAfterDeadline'](userId)
      expect(result).toBe(true)
      expect(userDataSubservice.getActiveAndLockedDeliveryMethodsWithDates).toHaveBeenCalledWith({
        id: userId,
      })
    })
  })

  describe('updateGdprConsent', () => {
    it('should persist a user consent for a physical entity', async () => {
      const cognitoUserData = cognitoUserDataWithTierFactory({
        [CognitoUserAttributesEnum.ACCOUNT_TYPE]: CognitoUserAccountTypesEnum.PHYSICAL_ENTITY,
      })
      userDataSubservice.getOrFallbackCreateUser.mockResolvedValue({
        id: 'user-id',
        externalId: 'external-id',
      } as never)

      await service.updateGdprConsent(cognitoUserData, ConsentEnum.MARKETING, true)

      expect(userDataSubservice.getOrFallbackCreateUser).toHaveBeenCalledWith(cognitoUserData)
      expect(userDataSubservice.setUserConsents).toHaveBeenCalledWith('user-id', 'external-id', [
        { consentType: ConsentEnum.MARKETING, isGranted: true },
      ])
      expect(userDataSubservice.getOrFallbackCreateLegalPerson).not.toHaveBeenCalled()
      expect(userDataSubservice.setLegalPersonConsents).not.toHaveBeenCalled()
    })

    it('should persist a revoked consent for a physical entity', async () => {
      const cognitoUserData = cognitoUserDataWithTierFactory({
        [CognitoUserAttributesEnum.ACCOUNT_TYPE]: CognitoUserAccountTypesEnum.PHYSICAL_ENTITY,
      })
      userDataSubservice.getOrFallbackCreateUser.mockResolvedValue({
        id: 'user-id',
        externalId: 'external-id',
      } as never)

      await service.updateGdprConsent(cognitoUserData, ConsentEnum.GENERAL, false)

      expect(userDataSubservice.setUserConsents).toHaveBeenCalledWith('user-id', 'external-id', [
        { consentType: ConsentEnum.GENERAL, isGranted: false },
      ])
    })

    it.each([
      CognitoUserAccountTypesEnum.LEGAL_ENTITY,
      CognitoUserAccountTypesEnum.SELF_EMPLOYED_ENTITY,
    ])('should persist a legal person consent for account type %s', async (accountType) => {
      const cognitoUserData = cognitoUserDataWithTierFactory({
        [CognitoUserAttributesEnum.ACCOUNT_TYPE]: accountType,
      })
      userDataSubservice.getOrFallbackCreateLegalPerson.mockResolvedValue({
        id: 'legal-person-id',
        externalId: 'external-id',
      } as never)

      await service.updateGdprConsent(cognitoUserData, ConsentEnum.MARKETING, true)

      expect(userDataSubservice.getOrFallbackCreateLegalPerson).toHaveBeenCalledWith(
        cognitoUserData
      )
      expect(userDataSubservice.setLegalPersonConsents).toHaveBeenCalledWith(
        'legal-person-id',
        'external-id',
        [{ consentType: ConsentEnum.MARKETING, isGranted: true }]
      )
      expect(userDataSubservice.getOrFallbackCreateUser).not.toHaveBeenCalled()
      expect(userDataSubservice.setUserConsents).not.toHaveBeenCalled()
    })

    it('should throw for an unknown account type', async () => {
      const cognitoUserData = cognitoUserDataWithTierFactory({
        [CognitoUserAttributesEnum.ACCOUNT_TYPE]:
          'unknown' as unknown as CognitoUserAccountTypesEnum,
      })

      await expect(
        service.updateGdprConsent(cognitoUserData, ConsentEnum.MARKETING, true)
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorEnum: UserErrorsEnum.COGNITO_TYPE_ERROR,
        message: UserErrorsResponseEnum.COGNITO_TYPE_ERROR,
        console: {
          userSub: cognitoUserData.sub,
          accountType: 'unknown',
          tier: cognitoUserData.tier,
          consentType: ConsentEnum.MARKETING,
        },
        alert: true,
      })

      expect(userDataSubservice.setUserConsents).not.toHaveBeenCalled()
      expect(userDataSubservice.setLegalPersonConsents).not.toHaveBeenCalled()
    })
  })

  describe('setDeliveryMethodPreference', () => {
    it('should delegate to the subservice for a physical entity', async () => {
      const cognitoUserData = cognitoUserDataWithTierFactory({
        [CognitoUserAttributesEnum.ACCOUNT_TYPE]: CognitoUserAccountTypesEnum.PHYSICAL_ENTITY,
        sub: 'cognito-sub-id',
      })

      await service.setDeliveryMethodPreference(
        cognitoUserData,
        DeliveryMethodUserPreferenceEnum.CITY_ACCOUNT
      )

      expect(userDataSubservice.setDeliveryMethodPreference).toHaveBeenCalledWith(
        'cognito-sub-id',
        DeliveryMethodUserPreferenceEnum.CITY_ACCOUNT
      )
    })

    it.each([
      CognitoUserAccountTypesEnum.LEGAL_ENTITY,
      CognitoUserAccountTypesEnum.SELF_EMPLOYED_ENTITY,
      'unknown' as unknown as CognitoUserAccountTypesEnum,
    ])('should reject account type %s', async (accountType) => {
      const cognitoUserData = cognitoUserDataWithTierFactory({
        [CognitoUserAttributesEnum.ACCOUNT_TYPE]: accountType,
      })

      await expect(
        service.setDeliveryMethodPreference(
          cognitoUserData,
          DeliveryMethodUserPreferenceEnum.CITY_ACCOUNT
        )
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorEnum: UserErrorsEnum.COGNITO_TYPE_ERROR,
        message: UserErrorsResponseEnum.COGNITO_TYPE_ERROR,
        console: {
          userSub: cognitoUserData.sub,
          accountType,
          tier: cognitoUserData.tier,
          deliveryMethod: DeliveryMethodUserPreferenceEnum.CITY_ACCOUNT,
        },
        alert: true,
      })

      expect(userDataSubservice.setDeliveryMethodPreference).not.toHaveBeenCalled()
    })
  })

  describe('getUserDataByBirthNumber', () => {
    it('should return the user data', async () => {
      const user = userFactory({
        birthNumber: '9001011234',
        externalId: 'external-id',
        userAttribute: 'TAX_USER',
        taxDeliveryMethodAtLockDate: DeliveryMethodEnum.EDESK,
      })
      prismaMock.user.findUnique.mockResolvedValue(user)

      const result = await service.getUserDataByBirthNumber('9001011234')

      expect(result).toEqual({
        email: user.email,
        birthNumber: user.birthNumber,
        externalId: user.externalId,
        userAttribute: user.userAttribute,
        taxDeliveryMethodAtLockDate: user.taxDeliveryMethodAtLockDate,
      })
      expect(prismaMock.user.findUnique).toHaveBeenCalledWith(
        expectObjectContaining({ where: expectObjectContaining({ birthNumber: '9001011234' }) })
      )
    })

    it('should throw when no active user has the birth number', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null)

      await expect(service.getUserDataByBirthNumber('9001011234')).rejects.toThrowEqualLogNestError(
        {
          status: HttpStatus.NOT_FOUND,
          errorEnum: AdminErrorsEnum.BIRTH_NUMBER_NOT_FOUND,
          message: AdminErrorsResponseEnum.BIRTH_NUMBER_NOT_FOUND,
        }
      )
    })
  })

  describe('getUsersDataByBirthNumbers', () => {
    it('should map found users by birth number', async () => {
      const user = userFactory({
        birthNumber: '9001011234',
        externalId: 'external-id',
        userAttribute: 'TAX_USER',
        taxDeliveryMethodAtLockDate: DeliveryMethodEnum.EDESK,
      })
      prismaMock.user.findMany.mockResolvedValue([user])

      const result = await service.getUsersDataByBirthNumbers(['9001011234', '9001015678'])

      expect(result).toEqual({
        '9001011234': {
          email: user.email,
          birthNumber: user.birthNumber,
          externalId: user.externalId,
          userAttribute: user.userAttribute,
          taxDeliveryMethodAtLockDate: user.taxDeliveryMethodAtLockDate,
        },
      })
      expect(prismaMock.user.findMany).toHaveBeenCalledWith(
        expectObjectContaining({
          where: expectObjectContaining({ birthNumber: { in: ['9001011234', '9001015678'] } }),
        })
      )
    })

    it('should skip users without birth number', async () => {
      prismaMock.user.findMany.mockResolvedValue([userFactory({ birthNumber: null })])

      const result = await service.getUsersDataByBirthNumbers(['9001011234'])

      expect(result).toEqual({})
    })
  })
})
