import { createMock } from '@golevelup/ts-vitest'
import { Test, TestingModule } from '@nestjs/testing'
import type { Mocked } from 'vitest'

import { cognitoUserDataFactory } from '../../__tests__/factories/cognitoUserData.factory'
import { CognitoUserAttributesTierEnum, ConsentEnum } from '../../generated/prisma/enums'
import { IdentityVerificationService } from '../../identity-verification/identity-verification.service'
import { UserOfficialCorrespondenceChannelEnum } from '../../user/dtos/gdpr.user.dto'
import {
  CognitoUserAccountTypesEnum,
  CognitoUserAttributesEnum,
} from '../../utils/global-dtos/cognito.dto'
import { CognitoSubservice } from '../../utils/subservices/cognito.subservice'
import { UserIdentitySubservice } from '../../utils/subservices/user-identity.subservice'
import {
  BloomreachCommandNameEnum,
  BloomreachConsentActionEnum,
  BloomreachEventNameEnum,
} from '../bloomreach.types'
import { BloomreachPayloadBuilder } from '../bloomreach-payload.builder'
import { BloomreachContactDatabaseService } from '../contact-database/bloomreach-contact-database.service'

describe('BloomreachPayloadBuilder', () => {
  let builder: BloomreachPayloadBuilder
  let cognitoSubservice: Mocked<CognitoSubservice>
  let contactDbService: Mocked<BloomreachContactDatabaseService>
  let userIdentitySubservice: Mocked<UserIdentitySubservice>
  let identityVerificationService: Mocked<IdentityVerificationService>

  const externalId = 'test-cognito-id'

  const baseCognitoUser = cognitoUserDataFactory({
    sub: externalId,
    idUser: externalId,
    given_name: 'John',
    family_name: 'Doe',
    name: 'John Doe',
    email: 'john@example.com',
    UserCreateDate: new Date('2025-01-15T10:00:00Z'),
    UserLastModifiedDate: new Date('2025-06-01T12:00:00Z'),
    [CognitoUserAttributesEnum.OAUTH_ORIGIN_CLIENT_NAME]: undefined,
  })

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BloomreachPayloadBuilder,
        { provide: CognitoSubservice, useValue: createMock<CognitoSubservice>() },
        {
          provide: BloomreachContactDatabaseService,
          useValue: createMock<BloomreachContactDatabaseService>(),
        },
        { provide: UserIdentitySubservice, useValue: createMock<UserIdentitySubservice>() },
        {
          provide: IdentityVerificationService,
          useValue: createMock<IdentityVerificationService>(),
        },
      ],
    }).compile()

    builder = module.get<BloomreachPayloadBuilder>(BloomreachPayloadBuilder)
    cognitoSubservice = module.get(CognitoSubservice)
    contactDbService = module.get(BloomreachContactDatabaseService)
    userIdentitySubservice = module.get(UserIdentitySubservice)
    identityVerificationService = module.get(IdentityVerificationService)
    identityVerificationService.getIdentity.mockResolvedValue({
      accountType: CognitoUserAccountTypesEnum.PHYSICAL_ENTITY,
      tier: CognitoUserAttributesTierEnum.NEW,
    })
  })

  describe('buildCustomerCommand', () => {
    it('should build a basic customer command with user data', async () => {
      cognitoSubservice.getDataFromCognito.mockResolvedValue(baseCognitoUser)
      userIdentitySubservice.getActiveDeliveryMethod.mockResolvedValue(null)

      const result = await builder.buildCustomerCommand(externalId)

      expect(result.commandName).toBe(BloomreachCommandNameEnum.CUSTOMERS)
      expect(result.commandData.customer_ids.city_account_id).toBe(externalId)
      expect(result.commandData.properties.first_name).toBe('John')
      expect(result.commandData.properties.last_name).toBe('Doe')
      expect(result.commandData.properties.email).toBe('john@example.com')
      expect(result.commandData.properties.registration_date).toBe('2025-01-15T10:00:00.000Z')
      expect(result.commandData.update_timestamp).toBeCloseTo(Date.now() / 1000, -1)
    })

    it('should include phone number when provided', async () => {
      cognitoSubservice.getDataFromCognito.mockResolvedValue(baseCognitoUser)
      userIdentitySubservice.getActiveDeliveryMethod.mockResolvedValue(null)

      const result = await builder.buildCustomerCommand(externalId, '0900123456')

      expect(result.commandData.properties.phone).toBe('0900123456')
    })

    it('should include contact_id for identity-verified users with birth number', async () => {
      cognitoSubservice.getDataFromCognito.mockResolvedValue(baseCognitoUser)
      identityVerificationService.getIdentity.mockResolvedValue({
        accountType: CognitoUserAccountTypesEnum.PHYSICAL_ENTITY,
        tier: CognitoUserAttributesTierEnum.IDENTITY_CARD,
      })
      userIdentitySubservice.getVerifiedIdentifiers.mockResolvedValue({
        birthNumber: '9001011234',
        ico: undefined,
      })
      contactDbService.upsert.mockResolvedValue('contact-123')
      userIdentitySubservice.getActiveDeliveryMethod.mockResolvedValue(
        UserOfficialCorrespondenceChannelEnum.EDESK
      )

      const result = await builder.buildCustomerCommand(externalId)

      expect(result.commandData.customer_ids.contact_id).toBe('contact-123')
      expect(result.commandData.properties.is_identity_verified).toBe(true)
      expect(contactDbService.upsert).toHaveBeenCalledWith(
        'john@example.com',
        '9001011234',
        undefined,
        externalId
      )
    })

    it('should add phone to contact database when contact_id and phone are provided', async () => {
      cognitoSubservice.getDataFromCognito.mockResolvedValue(baseCognitoUser)
      identityVerificationService.getIdentity.mockResolvedValue({
        accountType: CognitoUserAccountTypesEnum.PHYSICAL_ENTITY,
        tier: CognitoUserAttributesTierEnum.EID,
      })
      userIdentitySubservice.getVerifiedIdentifiers.mockResolvedValue({
        birthNumber: '9001011234',
      })
      contactDbService.upsert.mockResolvedValue('contact-456')
      userIdentitySubservice.getActiveDeliveryMethod.mockResolvedValue(null)

      await builder.buildCustomerCommand(externalId, '0900123456')

      expect(contactDbService.addPhone).toHaveBeenCalledWith('contact-456', '0900123456')
    })

    it('should not look up contact for non-verified users', async () => {
      cognitoSubservice.getDataFromCognito.mockResolvedValue(baseCognitoUser)
      userIdentitySubservice.getActiveDeliveryMethod.mockResolvedValue(null)

      const result = await builder.buildCustomerCommand(externalId)

      expect(userIdentitySubservice.getVerifiedIdentifiers).not.toHaveBeenCalled()
      expect(result.commandData.customer_ids.contact_id).toBeUndefined()
    })

    it('should include correspondence channel for physical entities', async () => {
      cognitoSubservice.getDataFromCognito.mockResolvedValue(baseCognitoUser)
      userIdentitySubservice.getActiveDeliveryMethod.mockResolvedValue(
        UserOfficialCorrespondenceChannelEnum.EDESK
      )

      const result = await builder.buildCustomerCommand(externalId)

      expect(result.commandData.properties.current_tax_correspondence_channel).toBe(
        UserOfficialCorrespondenceChannelEnum.EDESK
      )
    })

    it('should not fetch correspondence channel for non-physical entities', async () => {
      cognitoSubservice.getDataFromCognito.mockResolvedValue(baseCognitoUser)
      identityVerificationService.getIdentity.mockResolvedValue({
        accountType: CognitoUserAccountTypesEnum.LEGAL_ENTITY,
        tier: CognitoUserAttributesTierEnum.NEW,
      })

      const result = await builder.buildCustomerCommand(externalId)

      expect(userIdentitySubservice.getActiveDeliveryMethod).not.toHaveBeenCalled()
      expect(result.commandData.properties.current_tax_correspondence_channel).toBeUndefined()
    })

    it('should take the account type and tier from the database, not from Cognito', async () => {
      cognitoSubservice.getDataFromCognito.mockResolvedValue(baseCognitoUser)
      identityVerificationService.getIdentity.mockResolvedValue({
        accountType: CognitoUserAccountTypesEnum.SELF_EMPLOYED_ENTITY,
        tier: CognitoUserAttributesTierEnum.EID,
      })
      userIdentitySubservice.getVerifiedIdentifiers.mockResolvedValue({
        birthNumber: '9001011234',
        ico: '12345678',
      })
      contactDbService.upsert.mockResolvedValue('contact-789')

      const result = await builder.buildCustomerCommand(externalId)

      expect(identityVerificationService.getIdentity).toHaveBeenCalledWith(
        externalId,
        CognitoUserAccountTypesEnum.PHYSICAL_ENTITY
      )
      expect(result.commandData.properties.person_type).toBe(
        CognitoUserAccountTypesEnum.SELF_EMPLOYED_ENTITY
      )
      expect(result.commandData.properties.is_identity_verified).toBe(true)
    })
  })

  describe('buildAnonymizeCommand', () => {
    it('should return a customers command with empty properties', () => {
      const updateTimestamp = 200
      const result = builder.buildAnonymizeCommand(externalId, updateTimestamp)

      expect(result.commandName).toBe(BloomreachCommandNameEnum.CUSTOMERS)
      expect(result.commandData.customer_ids.city_account_id).toBe(externalId)
      expect(result.commandData.properties.first_name).toBe('')
      expect(result.commandData.properties.email).toBe('')
      expect(result.commandData.properties.is_identity_verified).toBe(false)
      expect(result.commandData.update_timestamp).toBe(updateTimestamp)
    })
  })

  describe('buildConsentEventCommands', () => {
    it('should build a consent event command from a consent record', () => {
      const result = builder.buildConsentEventCommands(
        [{ consentType: ConsentEnum.MARKETING, isGranted: true }],
        externalId
      )

      expect(result).toHaveLength(1)
      expect(result[0].commandName).toBe(BloomreachCommandNameEnum.CUSTOMERS_EVENTS)
      expect(result[0].commandData.customer_ids.city_account_id).toBe(externalId)
      expect(result[0].commandData.event_type).toBe(BloomreachEventNameEnum.CONSENT)
      expect(result[0].commandData.properties.action).toBe(BloomreachConsentActionEnum.ACCEPT)
      expect(result[0].commandData.properties.category).toBe('ESBS-MARKETING')
      expect(result[0].commandData.properties.valid_until).toBe('unlimited')
      expect(result[0].commandData.timestamp).toBeCloseTo(Date.now() / 1000, -1)
    })

    it('should map each consent type and grant state to category and action', () => {
      const result = builder.buildConsentEventCommands(
        [
          { consentType: ConsentEnum.MARKETING, isGranted: true },
          { consentType: ConsentEnum.GENERAL, isGranted: false },
        ],
        externalId
      )

      expect(result).toHaveLength(2)
      expect(result[0].commandData.properties).toMatchObject({
        category: 'ESBS-MARKETING',
        action: BloomreachConsentActionEnum.ACCEPT,
      })
      expect(result[1].commandData.properties).toMatchObject({
        category: 'ESBS-GENERAL',
        action: BloomreachConsentActionEnum.REJECT,
      })
    })
  })
})
