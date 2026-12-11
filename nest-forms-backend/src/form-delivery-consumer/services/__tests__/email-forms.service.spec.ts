import {
  ErrorEnum,
  ErrorFactoryService,
  LineLoggerService,
} from '@bratislava/log-nest'
import { createMock } from '@golevelup/ts-vitest'
import { MailgunTemplateEnum } from '@konto-shared/forms/definitions/emailFormTypes'
import {
  FormDefinitionEmail,
  FormDefinitionType,
} from '@konto-shared/forms/definitions/formDefinitionTypes'
import * as getFormDefinitionBySlug from '@konto-shared/forms/definitions/getFormDefinitionBySlug'
import * as formDataExtractors from '@konto-shared/forms/form-utils/formDataExtractors'
import * as baOmitExtraData from '@konto-shared/forms/form-utils/omitExtraData'
import { FormSendPolicy } from '@konto-shared/forms/send-policy/sendPolicy'
import * as renderSummaryEmail from '@konto-shared/forms/summary-email/renderSummaryEmail'
import { ClusterEnv } from '@konto-shared/utils/env'
import { HttpStatus } from '@nestjs/common'
import { Test, TestingModule } from '@nestjs/testing'
import type { Mocked, MockInstance } from 'vitest'

import prismaMock from '../../../../test/singleton'
import { createTestFormSummary } from '../../../__tests__/factories/form.factory'
import { createTestFormDefinitionSlovenskoSkGeneric } from '../../../__tests__/factories/formDefinition.factory'
import {
  expectArrayContaining,
  expectObjectContaining,
} from '../../../__tests__/matchers'
import BaConfigService from '../../../config/ba-config.service'
import ConvertService from '../../../convert/convert.service'
import FormValidatorRegistryService from '../../../form-validator-registry/form-validator-registry.service'
import {
  FormsErrorsEnum,
  FormsErrorsResponseEnum,
} from '../../../forms/forms.errors.enum'
import { FormError, Forms, FormState } from '../../../generated/prisma/client'
import { MailerAttachment } from '../../../mailer/mailer.interface'
import MailgunService from '../../../mailer/mailgun.service'
import OloMailerService from '../../../mailer/olo-mailer.service'
import PrismaService from '../../../prisma/prisma.service'
import alertReporting from '../../../utils/constants/error.alerts'
import { SendEmailInputDto } from '../../../utils/global-dtos/mailgun.dto'
import {
  EmailFormsErrorsEnum,
  EmailFormsErrorsResponseEnum,
} from '../../errors/email-forms.errors.enum'
import EmailFormsService from '../email-forms.service'

vi.mock('@konto-shared/forms/definitions/getFormDefinitionBySlug')
vi.mock('@konto-shared/forms/summary-email/renderSummaryEmail')
vi.mock('@konto-shared/forms/form-utils/omitExtraData')
vi.mock('@konto-shared/forms/form-utils/formDataExtractors')

const formId = 'test-form-id'
const userEmail = 'test@example.com'
const userFirstName = 'Test'
const mockExtractedSubject = 'Mock Extracted Subject'
const mockExtractedTechnicalSubject = 'Test technical Subject'
const mockExtractedEmail = 'extracted@example.com'
const mockExtractedName = 'Extracted Name'
const mockExtractedOloEmail = 'extracted-olo@example.com'
const mockExtractedOloName = 'Extracted OLO Name'

const mockForm = {
  id: formId,
  createdAt: new Date(),
  updatedAt: new Date(),
  externalId: null,
  userExternalId: '12345678-1234-1234-1234-123456789012',
  cognitoGuestIdentityId: null,
  email: 'form-email@example.com',
  mainUri: 'uri://test-main-uri',
  actorUri: 'uri://test-actor-uri',
  ownerType: null,
  ico: null,
  state: FormState.PROCESSING,
  error: FormError.NONE,
  jsonVersion: '1.0',
  formDataJson: { test: 'data' },
  formDataGinis: null,
  formSignature: null,
  ginisDocumentId: null,
  senderId: null,
  recipientId: null,
  finishSubmission: null,
  formDefinitionSlug: 'test-form-email',
  formSummary: createTestFormSummary(),
  files: [],
  archived: false,
  ginisState: 'CREATED',
  formDataBase64: null,
  formSentAt: new Date(),
} as Forms

const mockFormWithOloDefinition = {
  ...mockForm,
  id: 'test-form-olo-id',
  formDefinitionSlug: 'test-form-olo',
}

const mockFormDefinitionWithSendEmail = {
  slug: 'test-form-email',
  type: FormDefinitionType.Email,
  title: 'Test Form Email',
  schema: {},
  jsonVersion: '1.0',
  sendPolicy: FormSendPolicy.NotAuthenticated,
  termsAndConditions: 'test-terms',
  email: {
    address: {
      prod: ['department@bratislava.sk'],
      test: ['department-test@bratislava.sk'],
    },
    fromAddress: {
      prod: 'department-from@bratislava.sk',
      test: 'department-from-test@bratislava.sk',
    },
    mailer: 'mailgun',
    extractEmail: { type: 'schemaless', extractFn: () => mockExtractedEmail },
    extractName: { type: 'schemaless', extractFn: () => mockExtractedName },
    newSubmissionTemplate: MailgunTemplateEnum.OLO_NEW_SUBMISSION,
    userResponseTemplate: MailgunTemplateEnum.GINIS_SENT,
    sendJsonDataAttachmentInTechnicalMail: true,
  },
  files: {
    slots: [],
  },
}

const mockFormDefinitionWithSendOloEmail = {
  slug: 'test-form-olo',
  type: FormDefinitionType.Email,
  title: 'Test Form Email',
  schema: {},
  jsonVersion: '1.0',
  sendPolicy: FormSendPolicy.NotAuthenticated,
  termsAndConditions: 'test-terms',
  email: {
    mailer: 'olo',
    newSubmissionTemplate: MailgunTemplateEnum.OLO_NEW_SUBMISSION,
    userResponseTemplate: MailgunTemplateEnum.GINIS_SENT,
    extractEmail: {
      type: 'schemaless',
      extractFn: () => mockExtractedOloEmail,
    },
    extractName: { type: 'schemaless', extractFn: () => mockExtractedOloName },
    address: { prod: ['olo@bratislava.sk'], test: ['olo-test@bratislava.sk'] },
    fromAddress: {
      prod: 'from-olo@bratislava.sk',
      test: 'from-olo-test@bratislava.sk',
    }, // Test with specified emailFrom
    // No sendJsonDataAttachmentInTechnicalMail specified, to test undefined behavior
  },
  files: {
    slots: [],
  },
}

const mockBaConfigService = {
  environment: { clusterEnv: ClusterEnv.Production },
  tokens: { jwtSecret: 'test-secret' },
  self: { url: 'http://localhost:3000' },
}

describe('EmailFormsService', () => {
  let service: EmailFormsService
  let mailgunService: Mocked<MailgunService>
  let oloMailerService: Mocked<OloMailerService>
  let logger: LineLoggerService
  const errorFactory = new ErrorFactoryService({ alertReporting })

  beforeEach(async () => {
    mockBaConfigService.environment = { clusterEnv: ClusterEnv.Production }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: LineLoggerService,
          useValue: createMock<LineLoggerService>(),
        },
        EmailFormsService,
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
        {
          provide: MailgunService,
          useValue: createMock<MailgunService>(),
        },
        {
          provide: OloMailerService,
          useValue: createMock<OloMailerService>(),
        },
        {
          provide: BaConfigService,
          useValue: mockBaConfigService,
        },
        {
          provide: ConvertService,
          useValue: createMock<ConvertService>(),
        },
        {
          provide: FormValidatorRegistryService,
          useValue: createMock<FormValidatorRegistryService>(),
        },
        { provide: ErrorFactoryService, useValue: errorFactory },
      ],
    }).compile()

    service = module.get<EmailFormsService>(EmailFormsService)
    mailgunService = module.get(MailgunService)
    oloMailerService = module.get(OloMailerService)
    logger = module.get(LineLoggerService)

    vi.spyOn(console, 'log').mockImplementation(vi.fn())
    vi.spyOn(console, 'error').mockImplementation(vi.fn())
    vi.spyOn(console, 'warn').mockImplementation(vi.fn())
    vi.spyOn(console, 'info').mockImplementation(vi.fn())
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })

  describe('sendEmailForm', () => {
    let extractEmailFormEmailSpy: MockInstance
    let extractEmailFormNameSpy: MockInstance
    let extractFormSubjectSpy: MockInstance

    beforeEach(async () => {
      prismaMock.forms.findUnique.mockResolvedValue(mockForm)
      prismaMock.forms.update.mockResolvedValue(mockForm)
      vi.when(vi.mocked(getFormDefinitionBySlug.getFormDefinitionBySlug), {
        onUnmatched: () => null,
      })
        .calledWith('test-form-email')
        .thenReturn(mockFormDefinitionWithSendEmail as FormDefinitionEmail)
        .calledWith('test-form-olo')
        .thenReturn(mockFormDefinitionWithSendOloEmail as FormDefinitionEmail)
      vi.spyOn(renderSummaryEmail, 'renderSummaryEmail').mockResolvedValue(
        '<html>Test Email Content</html>',
      )
      vi.spyOn(baOmitExtraData, 'baOmitExtraData').mockReturnValue({
        test: 'data',
      })
      vi.spyOn(
        formDataExtractors,
        'extractEmailFormAddress',
      ).mockImplementation(
        (
          await vi.importActual<typeof formDataExtractors>(
            '@konto-shared/forms/form-utils/formDataExtractors',
          )
        ).extractEmailFormAddress,
      )

      extractEmailFormEmailSpy = vi
        .spyOn(formDataExtractors, 'extractEmailFormEmail')
        .mockReturnValue(mockExtractedEmail)
      extractEmailFormNameSpy = vi
        .spyOn(formDataExtractors, 'extractEmailFormName')
        .mockReturnValue(mockExtractedName)
      extractFormSubjectSpy = vi
        .spyOn(formDataExtractors, 'extractFormSubjectPlain')
        .mockReturnValue(mockExtractedSubject)

      mailgunService.sendEmail.mockResolvedValue()
      oloMailerService.sendEmail.mockResolvedValue()
    })

    it('should successfully send emails using sendEmail function and update form state', async () => {
      await service.sendEmailForm(formId, userEmail, userFirstName)

      // Should look up the form in the database
      expect(prismaMock.forms.findUnique).toHaveBeenCalledWith({
        where: {
          id: formId,
          archived: false,
        },
        include: {
          files: true,
        },
      })

      // Should get form definition
      expect(
        getFormDefinitionBySlug.getFormDefinitionBySlug,
      ).toHaveBeenCalledWith(mockForm.formDefinitionSlug)

      // Check subject extraction
      expect(extractFormSubjectSpy).toHaveBeenCalledWith(
        mockFormDefinitionWithSendEmail,
        mockForm.formDataJson,
      )

      // Should send email to department
      expect(mailgunService.sendEmail).toHaveBeenCalledTimes(2)
      expect(mailgunService.sendEmail).toHaveBeenNthCalledWith(1, {
        data: expectObjectContaining({
          to: mockFormDefinitionWithSendEmail.email.address.prod.join(', '),
          template: mockFormDefinitionWithSendEmail.email.newSubmissionTemplate,
          data: expectObjectContaining({
            formId: mockForm.id,
            slug: mockFormDefinitionWithSendEmail.slug,
            messageSubject: mockExtractedSubject,
          }),
        }),
        emailFrom: mockFormDefinitionWithSendEmail.email.fromAddress.prod,
        attachments: expectArrayContaining([
          expectObjectContaining({
            filename: 'submission.json',
            content: expect.any(Buffer) as Buffer,
          }),
        ]),
        subject: undefined,
      })

      // Should send confirmation email to user
      expect(mailgunService.sendEmail).toHaveBeenNthCalledWith(2, {
        data: expectObjectContaining({
          to: userEmail,
          template: mockFormDefinitionWithSendEmail.email.userResponseTemplate,
          data: expectObjectContaining({
            formId: mockForm.id,
            firstName: userFirstName,
            slug: mockFormDefinitionWithSendEmail.slug,
            messageSubject: mockExtractedSubject,
          }),
        }),
        emailFrom: mockFormDefinitionWithSendEmail.email.fromAddress.prod,
        attachments: expectArrayContaining([
          expectObjectContaining({
            filename: 'potvrdenie.pdf',
          }),
        ]),
      })

      // Should update the form state to FINISHED
      expect(prismaMock.forms.update).toHaveBeenCalledWith({
        where: {
          id: mockForm.id,
        },
        data: {
          state: FormState.FINISHED,
          error: FormError.NONE,
        },
      })
    })

    it('should successfully send emails using sendOloEmail function and update form state', async () => {
      prismaMock.forms.findUnique.mockResolvedValue(mockFormWithOloDefinition)
      prismaMock.forms.update.mockResolvedValue(mockFormWithOloDefinition)
      extractEmailFormEmailSpy.mockReturnValue(mockExtractedOloEmail)
      extractEmailFormNameSpy.mockReturnValue(mockExtractedOloName)

      await service.sendEmailForm(
        mockFormWithOloDefinition.id,
        userEmail,
        userFirstName,
      )

      // Should look up the form in the database
      expect(prismaMock.forms.findUnique).toHaveBeenCalledWith({
        where: {
          id: mockFormWithOloDefinition.id,
          archived: false,
        },
        include: {
          files: true,
        },
      })

      // Should get form definition
      expect(
        getFormDefinitionBySlug.getFormDefinitionBySlug,
      ).toHaveBeenCalledWith(mockFormWithOloDefinition.formDefinitionSlug)

      // Check subject extraction
      expect(extractFormSubjectSpy).toHaveBeenCalledWith(
        mockFormDefinitionWithSendOloEmail,
        mockFormWithOloDefinition.formDataJson,
      )

      // Should send email to department using sendOloEmail
      expect(oloMailerService.sendEmail).toHaveBeenCalledTimes(2)
      expect(oloMailerService.sendEmail).toHaveBeenNthCalledWith(1, {
        data: expectObjectContaining({
          to: mockFormDefinitionWithSendOloEmail.email.address.prod.join(', '),
          template:
            mockFormDefinitionWithSendOloEmail.email.newSubmissionTemplate,
          data: expectObjectContaining({
            formId: mockFormWithOloDefinition.id,
            slug: mockFormDefinitionWithSendOloEmail.slug,
            messageSubject: mockExtractedSubject,
          }),
        }),
        emailFrom: mockFormDefinitionWithSendOloEmail.email.fromAddress.prod,
        attachments: undefined,
        subject: undefined,
      })

      // Should send confirmation email to user using sendOloEmail
      expect(oloMailerService.sendEmail).toHaveBeenNthCalledWith(2, {
        data: expectObjectContaining({
          to: userEmail,
          template:
            mockFormDefinitionWithSendOloEmail.email.userResponseTemplate,
          data: expectObjectContaining({
            formId: mockFormWithOloDefinition.id,
            firstName: userFirstName,
            slug: mockFormDefinitionWithSendOloEmail.slug,
            messageSubject: mockExtractedSubject,
          }),
        }),
        emailFrom: mockFormDefinitionWithSendOloEmail.email.fromAddress.prod,
        attachments: expectArrayContaining([
          expectObjectContaining({
            filename: 'potvrdenie.pdf',
          }),
        ]),
      })

      // Should update the form state to FINISHED
      expect(prismaMock.forms.update).toHaveBeenCalledWith({
        where: {
          id: mockFormWithOloDefinition.id,
        },
        data: {
          state: FormState.FINISHED,
          error: FormError.NONE,
        },
      })
    })

    it('should throw NotFoundException when form is not found', async () => {
      prismaMock.forms.findUnique.mockResolvedValue(null)
      await expect(
        service.sendEmailForm(formId, userEmail, userFirstName),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.NOT_FOUND,
        errorEnum: FormsErrorsEnum.FORM_NOT_FOUND_ERROR,
        message: FormsErrorsResponseEnum.FORM_NOT_FOUND_ERROR,
        alert: true,
      })
    })

    it('should throw NotFoundException when form definition is not found', async () => {
      vi.spyOn(
        getFormDefinitionBySlug,
        'getFormDefinitionBySlug',
      ).mockReturnValue(null)

      await expect(
        service.sendEmailForm(formId, userEmail, userFirstName),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.NOT_FOUND,
        errorEnum: FormsErrorsEnum.FORM_DEFINITION_NOT_FOUND,
        message: `${FormsErrorsResponseEnum.FORM_DEFINITION_NOT_FOUND} ${mockForm.formDefinitionSlug}`,
        alert: true,
      })
    })

    it('should throw UnprocessableEntityException when form is not an email form', async () => {
      vi.spyOn(
        getFormDefinitionBySlug,
        'getFormDefinitionBySlug',
      ).mockReturnValue(createTestFormDefinitionSlovenskoSkGeneric())

      await expect(
        service.sendEmailForm(formId, userEmail, userFirstName),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorEnum: EmailFormsErrorsEnum.NOT_EMAIL_FORM,
        message: `${EmailFormsErrorsResponseEnum.NOT_EMAIL_FORM} Form id: ${formId}.`,
      })
    })

    it('should throw UnprocessableEntityException when formDataJson is null', async () => {
      const formWithoutData = {
        ...mockForm,
        formDataJson: null,
      }
      prismaMock.forms.findUnique.mockResolvedValue(formWithoutData)

      await expect(
        service.sendEmailForm(formId, userEmail, userFirstName),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorEnum: FormsErrorsEnum.EMPTY_FORM_DATA,
        message: FormsErrorsResponseEnum.EMPTY_FORM_DATA,
      })
    })

    it('should throw UnprocessableEntityException when formSummary is null', async () => {
      const formWithoutSummary = {
        ...mockForm,
        formSummary: null,
      }
      prismaMock.forms.findUnique.mockResolvedValue(formWithoutSummary)

      await expect(
        service.sendEmailForm(formId, userEmail, userFirstName),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorEnum: FormsErrorsEnum.EMPTY_FORM_SUMMARY,
        message: FormsErrorsResponseEnum.EMPTY_FORM_SUMMARY,
      })
    })

    it('should extract email from form data when userEmail is null', async () => {
      extractEmailFormEmailSpy.mockReturnValue(mockExtractedEmail)

      await service.sendEmailForm(formId, null, userFirstName)

      expect(extractEmailFormEmailSpy).toHaveBeenCalledWith(
        mockFormDefinitionWithSendEmail,
        mockForm.formDataJson,
      )
      expect(mailgunService.sendEmail).toHaveBeenNthCalledWith(2, {
        data: expectObjectContaining({
          to: mockExtractedEmail,
        }),
        emailFrom: mockFormDefinitionWithSendEmail.email.fromAddress.prod,
        attachments: expect.any(Array) as unknown[],
      })
    })

    it('should extract name from form data when userFirstName is null', async () => {
      extractEmailFormNameSpy.mockReturnValue(mockExtractedName)

      await service.sendEmailForm(formId, userEmail, null)

      expect(extractEmailFormNameSpy).toHaveBeenCalledWith(
        mockFormDefinitionWithSendEmail,
        mockForm.formDataJson,
      )
      expect(mailgunService.sendEmail).toHaveBeenNthCalledWith(2, {
        data: expectObjectContaining({
          data: expectObjectContaining({
            firstName: mockExtractedName,
          }),
        }),
        emailFrom: mockFormDefinitionWithSendEmail.email.fromAddress.prod,
        attachments: expect.any(Array) as unknown[],
      })
    })

    it('should log error but continue when sending confirmation email fails with sendEmail', async () => {
      const sendError = new Error('Email sending failed')
      mailgunService.sendEmail.mockResolvedValueOnce() // First call succeeds (department email)
      mailgunService.sendEmail.mockRejectedValueOnce(sendError) // Second call fails (user email)

      await service.sendEmailForm(formId, userEmail, userFirstName)

      // Should still update form state despite email failure
      expect(prismaMock.forms.update).toHaveBeenCalled()
      expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
        expect.toMatchLogNestError({
          errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
          message: 'Error while sending confirmation email.',
          console: { formId, hasEmail: true },
          error: sendError,
        }),
      )
    })

    it('should log error but continue when sending confirmation email fails with sendOloEmail', async () => {
      prismaMock.forms.findUnique.mockResolvedValue(mockFormWithOloDefinition)
      prismaMock.forms.update.mockResolvedValue(mockFormWithOloDefinition)
      const sendError = new Error('OLO email sending failed')

      oloMailerService.sendEmail.mockResolvedValueOnce() // First call succeeds (department email)
      oloMailerService.sendEmail.mockRejectedValueOnce(sendError) // Second call fails (user email)

      await service.sendEmailForm(
        mockFormWithOloDefinition.id,
        userEmail,
        userFirstName,
      )

      // Should still update form state despite email failure
      expect(prismaMock.forms.update).toHaveBeenCalled()
      expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
        expect.toMatchLogNestError({
          errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
          message: 'Error while sending confirmation email.',
          console: { formId: mockFormWithOloDefinition.id, hasEmail: true },
          error: sendError,
        }),
      )
    })

    it('should send JSON data as attachment when sendJsonDataAttachmentInTechnicalMail is true', async () => {
      await service.sendEmailForm(formId, userEmail, userFirstName)

      // First call (department email) should include JSON attachment
      expect(mailgunService.sendEmail).toHaveBeenNthCalledWith(1, {
        data: expect.anything() as SendEmailInputDto,
        emailFrom: expect.anything() as string | undefined,
        attachments: expectArrayContaining([
          expectObjectContaining({
            filename: 'submission.json',
            content: expect.any(Buffer) as Buffer,
          }),
        ]),
        subject: undefined,
      })
    })

    it('should not send JSON data as attachment when sendJsonDataAttachmentInTechnicalMail is undefined', async () => {
      prismaMock.forms.findUnique.mockResolvedValue(mockFormWithOloDefinition)
      prismaMock.forms.update.mockResolvedValue(mockFormWithOloDefinition)

      await service.sendEmailForm(
        mockFormWithOloDefinition.id,
        userEmail,
        userFirstName,
      )

      // First call (department email) should not include JSON attachment as sendJsonDataAttachmentInTechnicalMail is undefined
      expect(oloMailerService.sendEmail).toHaveBeenNthCalledWith(1, {
        data: expect.anything() as SendEmailInputDto,
        emailFrom: expect.anything() as string | undefined,
        attachments: undefined,
        subject: undefined,
      })
    })

    it('should not send JSON data as attachment when sendJsonDataAttachmentInTechnicalMail is false', async () => {
      const mockFormDefinitionWithNoJsonAttachment = {
        ...mockFormDefinitionWithSendEmail,
        email: {
          ...mockFormDefinitionWithSendEmail.email,
          sendJsonDataAttachmentInTechnicalMail: false,
        },
      } as FormDefinitionEmail
      vi.spyOn(
        getFormDefinitionBySlug,
        'getFormDefinitionBySlug',
      ).mockReturnValue(mockFormDefinitionWithNoJsonAttachment)

      await service.sendEmailForm(formId, userEmail, userFirstName)

      // First call (department email) should not include JSON attachment
      expect(mailgunService.sendEmail).toHaveBeenNthCalledWith(1, {
        data: expect.anything() as SendEmailInputDto,
        emailFrom: expect.anything() as string | undefined,
        attachments: undefined,
        subject: undefined,
      })
    })

    it('should log error but continue when updating form state fails', async () => {
      const updateError = new Error('Database error')
      prismaMock.forms.update.mockRejectedValue(updateError)

      await service.sendEmailForm(formId, userEmail, userFirstName)

      expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
        expect.toMatchLogNestError({
          errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
          message: 'Setting form state to FINISHED failed.',
          console: { formId },
          error: updateError,
        }),
      )
    })

    it('should take email based on CLUSTER_ENV', async () => {
      mockBaConfigService.environment = { clusterEnv: ClusterEnv.Production }

      await service.sendEmailForm(formId, null, null)

      expect(mailgunService.sendEmail).toHaveBeenNthCalledWith(1, {
        data: expectObjectContaining({
          to: 'department@bratislava.sk',
        }),
        emailFrom: mockFormDefinitionWithSendEmail.email.fromAddress.prod,
        attachments: expect.any(Array) as MailerAttachment[],
        subject: undefined,
      })
    })

    it('should take email based on CLUSTER_ENV and different emailFrom', async () => {
      mockBaConfigService.environment = { clusterEnv: ClusterEnv.Staging }
      prismaMock.forms.findUnique.mockResolvedValue(mockFormWithOloDefinition)

      await service.sendEmailForm(mockFormWithOloDefinition.id, null, null)

      expect(oloMailerService.sendEmail).toHaveBeenCalledWith({
        data: expectObjectContaining({
          to: 'olo-test@bratislava.sk',
        }),
        emailFrom: 'from-olo-test@bratislava.sk',
        attachments: undefined,
      })
    })

    it('should send both emails with parsed emailFrom', async () => {
      mockBaConfigService.environment = { clusterEnv: ClusterEnv.Production }
      prismaMock.forms.findUnique.mockResolvedValue(mockFormWithOloDefinition)

      await service.sendEmailForm(
        mockFormWithOloDefinition.id,
        'some@mail.com',
        'Name',
      )

      expect(oloMailerService.sendEmail).toHaveBeenNthCalledWith(1, {
        data: expectObjectContaining({
          to: 'olo@bratislava.sk',
        }),
        emailFrom: 'from-olo@bratislava.sk',
        attachments: undefined,
        subject: undefined,
      })
      expect(oloMailerService.sendEmail).toHaveBeenNthCalledWith(2, {
        data: expectObjectContaining({
          to: 'some@mail.com',
        }),
        emailFrom: 'from-olo@bratislava.sk',
        attachments: expect.any(Array) as MailerAttachment[],
      })
    })

    it('should use subject from the form definition if there is one', async () => {
      const formDefinitionWithSubject = {
        ...mockFormDefinitionWithSendEmail,
        subject: {
          extractTechnical: {
            type: 'schemaless' as const,
            extractFn: () => mockExtractedTechnicalSubject,
          },
        },
      }
      vi.spyOn(
        formDataExtractors,
        'extractFormSubjectTechnical',
      ).mockReturnValue(mockExtractedTechnicalSubject)
      vi.spyOn(
        getFormDefinitionBySlug,
        'getFormDefinitionBySlug',
      ).mockReturnValue(formDefinitionWithSubject as FormDefinitionEmail)
      await service.sendEmailForm(formId, userEmail, userFirstName)

      expect(mailgunService.sendEmail).toHaveBeenNthCalledWith(1, {
        data: expect.anything() as SendEmailInputDto,
        emailFrom: expect.anything() as string | undefined,
        attachments: expect.anything() as MailerAttachment[] | undefined,
        subject: mockExtractedTechnicalSubject,
      })
    })

    it('should append form ID to technical subject when enabled', async () => {
      const formDefinitionWithSubjectAndId = {
        ...mockFormDefinitionWithSendEmail,
        subject: {
          extractTechnical: {
            type: 'schemaless' as const,
            extractFn: () => mockExtractedTechnicalSubject,
          },
        },
        email: {
          ...mockFormDefinitionWithSendEmail.email,
          technicalEmailSubjectAppendId: true,
        },
      }
      vi.spyOn(
        formDataExtractors,
        'extractFormSubjectTechnical',
      ).mockReturnValue(mockExtractedTechnicalSubject)
      vi.spyOn(
        getFormDefinitionBySlug,
        'getFormDefinitionBySlug',
      ).mockReturnValue(formDefinitionWithSubjectAndId as FormDefinitionEmail)

      await service.sendEmailForm(formId, userEmail, userFirstName)

      expect(mailgunService.sendEmail).toHaveBeenNthCalledWith(1, {
        data: expect.anything() as SendEmailInputDto,
        emailFrom: expect.anything() as string | undefined,
        attachments: expect.anything() as MailerAttachment[] | undefined,
        subject: `${mockExtractedTechnicalSubject} [${formId}]`,
      })
    })
  })

  describe('resolveAddress', () => {
    it('should return prod address when CLUSTER_ENV is production', () => {
      mockBaConfigService.environment = { clusterEnv: ClusterEnv.Production }
      const addressObject = {
        test: 'test@example.com',
        prod: 'prod@example.com',
      }
      const result = service['resolveAddress'](addressObject)
      expect(result).toBe(addressObject.prod)
    })

    it('should return test address when CLUSTER_ENV is staging', () => {
      mockBaConfigService.environment = { clusterEnv: ClusterEnv.Staging }
      const addressObject = {
        test: 'test@example.com',
        prod: 'prod@example.com',
      }
      const result = service['resolveAddress'](addressObject)
      expect(result).toBe(addressObject.test)
    })

    it('should return test address when CLUSTER_ENV is development', () => {
      mockBaConfigService.environment = { clusterEnv: ClusterEnv.Dev }
      const addressObject = {
        test: 'test@example.com',
        prod: 'prod@example.com',
      }
      const result = service['resolveAddress'](addressObject)
      expect(result).toBe(addressObject.test)
    })
  })

  describe('resolveMultipleAddresses', () => {
    it('should return empty string when address list is empty', () => {
      mockBaConfigService.environment = { clusterEnv: ClusterEnv.Dev }
      const addressObject = {
        test: [] as string[],
        prod: [] as string[],
      }
      const result = service['resolveMultipleAddresses'](addressObject)
      expect(result).toBe('')
    })

    it('should join non-empty production addresses with comma separator', () => {
      mockBaConfigService.environment = { clusterEnv: ClusterEnv.Production }
      const addressObject = {
        test: ['test-1@example.com', 'test-2@example.com'],
        prod: ['prod-1@example.com', 'prod-2@example.com'],
      }
      const result = service['resolveMultipleAddresses'](addressObject)
      expect(result).toBe('prod-1@example.com, prod-2@example.com')
    })

    it('should return single address unchanged when only one recipient exists', () => {
      mockBaConfigService.environment = { clusterEnv: ClusterEnv.Production }
      const addressObject = {
        test: ['test-single@example.com'],
        prod: ['prod-single@example.com'],
      }
      const result = service['resolveMultipleAddresses'](addressObject)
      expect(result).toBe('prod-single@example.com')
    })
  })
})
