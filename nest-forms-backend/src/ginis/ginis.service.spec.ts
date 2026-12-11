import { Readable } from 'node:stream'

import { SslPridatSouborPridatSoubor } from '@bratislava/ginis-sdk'
import { ErrorFactoryService, LineLoggerService } from '@bratislava/log-nest'
import { createMock } from '@golevelup/ts-vitest'
import { FormDefinitionType } from '@konto-shared/forms/definitions/formDefinitionTypes'
import { getFormDefinitionBySlug } from '@konto-shared/forms/definitions/getFormDefinitionBySlug'
import { extractFormSubjectTechnical } from '@konto-shared/forms/form-utils/formDataExtractors'
import { buildSlovenskoSkXml } from '@konto-shared/forms/slovensko-sk/xmlBuilder'
import { NodeEnv } from '@konto-shared/utils/env'
import { getQueueToken } from '@nestjs/bull'
import { HttpStatus } from '@nestjs/common'
import { Test, TestingModule } from '@nestjs/testing'
import type { Mock } from 'vitest'

import prismaMock from '../../test/singleton'
import {
  createCityAccountUserApiResponseMock,
  createEmptyCityAccountUserApiResponseMock,
  createSlovenskoSkIdentitiesApiResponseMock,
} from '../__tests__/factories/apiResponse.factory'
import { createTestFile } from '../__tests__/factories/files.factory'
import {
  createTestForm,
  createTestFormWithFiles,
} from '../__tests__/factories/form.factory'
import { createTestFormDefinitionSlovenskoSkGeneric } from '../__tests__/factories/formDefinition.factory'
import { createMockGinisDocumentData } from '../__tests__/factories/ginisDocument.factory'
import {
  expectObjectContaining,
  expectStringContaining,
} from '../__tests__/matchers'
import ApiJwtTokensService from '../api-jwt-tokens/api-jwt-tokens.service'
import ClientsService from '../clients/clients.service'
import BaConfigService from '../config/ba-config.service'
import ConvertService from '../convert/convert.service'
import {
  FormsErrorsEnum,
  FormsErrorsResponseEnum,
} from '../forms/forms.errors.enum'
import {
  Files,
  FormError,
  Forms,
  FormState,
  GinisState,
} from '../generated/prisma/client'
import MailgunService from '../mailer/mailgun.service'
import { MinioStorageService } from '../minio-storage/minio-storage.service'
import NasesContactsService from '../nases/services/nases.contacts.service'
import PrismaService from '../prisma/prisma.service'
import alertReporting from '../utils/constants/error.alerts'
import { FormWithFiles } from '../utils/types/prisma'
import { GinisCheckDeliveryPayloadDto } from './dtos/ginis.response.dto'
import GinisService from './ginis.service'
import GinisHelper from './subservices/ginis.helper'
import GinisAPIService, {
  GinContactParams,
  GinContactType,
  SslFileUploadType,
  SslWflDocumentElectronicSourceExistence,
} from './subservices/ginis-api.service'

vi.mock('@konto-shared/forms/definitions/getFormDefinitionBySlug', () => ({
  getFormDefinitionBySlug: vi.fn(),
}))
vi.mock('./subservices/ginis.helper')
vi.mock('../rabbitmq-client/rabbitmq-client.service')
vi.mock('@konto-shared/forms/form-utils/formDataExtractors', () => ({
  extractFormSubjectPlain: vi.fn(),
  extractFormSubjectTechnical: vi.fn(),
}))
vi.mock('@konto-shared/forms/slovensko-sk/xmlBuilder', () => ({
  buildSlovenskoSkXml: vi.fn(),
}))

describe('GinisService', () => {
  let service: GinisService
  const errorFactory = new ErrorFactoryService({ alertReporting })

  beforeEach(async () => {
    vi.resetAllMocks()

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: LineLoggerService,
          useValue: createMock<LineLoggerService>(),
        },
        GinisService,
        GinisAPIService,
        GinisHelper,
        { provide: ClientsService, useValue: createMock<ClientsService>() },
        { provide: MailgunService, useValue: createMock<MailgunService>() },
        { provide: ConvertService, useValue: createMock<ConvertService>() },
        {
          provide: MinioStorageService,
          useValue: {
            download: vi.fn(),
          },
        },
        { provide: ErrorFactoryService, useValue: errorFactory },
        { provide: PrismaService, useValue: prismaMock },
        {
          provide: ApiJwtTokensService,
          useValue: createMock<ApiJwtTokensService>(),
        },
        {
          provide: NasesContactsService,
          useValue: createMock<NasesContactsService>(),
        },
        { provide: getQueueToken('sharepoint'), useValue: { add: vi.fn() } },
        {
          provide: BaConfigService,
          useValue: {
            environment: {
              nodeEnv: NodeEnv.Development,
            },
            ginisApi: {
              username: '',
              password: '',
              sslHost: '',
              sslMtomHost: '',
              ginHost: '',
              formIdPropertyId: '',
            },
            ginis: {
              shouldRegister: true,
            },
            minio: {
              buckets: {
                safe: '',
              },
            },
            cityAccountBackend: {
              apiKey: 'test-api-key',
            },
            slovenskoSk: {
              subNasesTechnicalAccount: 'test-sub',
              apiTokenPrivate: 'test-private-key',
            },
          },
        },
      ],
    }).compile()

    service = module.get<GinisService>(GinisService)

    // Create a real NasesContactsService instance for extraction methods
    // The extraction methods are pure functions that don't need dependencies
    const realNasesContactsService = new NasesContactsService(
      module.get(ErrorFactoryService),
      module.get(ClientsService),
      new LineLoggerService(NasesContactsService.name),
    )

    // Use real implementations for extraction methods
    vi.mocked(
      service['nasesContactsService'].extractNaturalPersonData,
    ).mockImplementation((contact) =>
      realNasesContactsService.extractNaturalPersonData(contact),
    )
    vi.mocked(
      service['nasesContactsService'].extractCorporateBodyData,
    ).mockImplementation((contact) =>
      realNasesContactsService.extractCorporateBodyData(contact),
    )
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })

  describe('onQueueConsumption', () => {
    const messageBase: GinisCheckDeliveryPayloadDto = {
      formId: 'id1',
      tries: 0,
      userData: {
        firstName: 'first',
        email: 'mail',
      },
    }

    const formBase: FormWithFiles = {
      files: [] as Files[],
      id: 'id1',
      ginisState: GinisState.CREATED,
      state: FormState.DELIVERED_NASES,
      formDefinitionSlug: 'slug',
    } as FormWithFiles

    it('should error when form does not exist', async () => {
      prismaMock.forms.findUnique.mockResolvedValue(null)
      const result = await service.onQueueConsumption(messageBase)

      const spy = vi.spyOn(service['ginisHelper'], 'setFormToError')
      expect(result.requeue).toBeFalsy()
      expect(spy).toHaveBeenCalled()
    })

    it('should error when form definition does not exist', async () => {
      ;(getFormDefinitionBySlug as Mock).mockReturnValue(null)

      prismaMock.forms.findUnique.mockResolvedValue({
        ...formBase,
      })

      await expect(
        service.onQueueConsumption(messageBase),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.NOT_FOUND,
        errorEnum: FormsErrorsEnum.FORM_DEFINITION_NOT_FOUND,
        message: `${FormsErrorsResponseEnum.FORM_DEFINITION_NOT_FOUND} ${formBase.formDefinitionSlug}`,
        alert: true,
      })
    })

    it('should error when form definition is not of a SlovenskoSkGeneric type', async () => {
      ;(getFormDefinitionBySlug as Mock).mockReturnValue({
        type: FormDefinitionType.SlovenskoSkTax,
      })

      prismaMock.forms.findUnique.mockResolvedValue({
        ...formBase,
      })

      await expect(
        service.onQueueConsumption(messageBase),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorEnum: FormsErrorsEnum.FORM_DEFINITION_NOT_SUPPORTED_TYPE,
        message: `onQueueConsumption: ${FormsErrorsResponseEnum.FORM_DEFINITION_NOT_SUPPORTED_TYPE}`,
        console: {
          formDefinitionType: FormDefinitionType.SlovenskoSkTax,
          formId: formBase.id,
        },
        alert: true,
      })
    })

    it('should run register if not yet registered', async () => {
      ;(getFormDefinitionBySlug as Mock).mockReturnValue({
        type: FormDefinitionType.SlovenskoSkGeneric,
        pospID: 'pospIdValue',
      })

      prismaMock.forms.findUnique.mockResolvedValue(formBase)

      const registerSpy = vi
        .spyOn(service, 'registerGinisDocument')
        .mockResolvedValue(false)

      // should only change state to allow register
      let result = await service.onQueueConsumption(messageBase)

      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            ginisState: GinisState.RUNNING_REGISTER,
          },
        }),
      )

      expect(registerSpy).not.toHaveBeenCalled()
      expect(result.requeue).toBeTruthy()
      vi.clearAllMocks()

      // should try to register and requeue if it couldn't find the document
      ;(getFormDefinitionBySlug as Mock).mockReturnValue({
        type: FormDefinitionType.SlovenskoSkGeneric,
        pospID: 'pospIdValue',
      })
      prismaMock.forms.findUnique.mockResolvedValue({
        ...formBase,
        ginisState: GinisState.RUNNING_REGISTER,
      })
      result = await service.onQueueConsumption(messageBase)
      expect(registerSpy).toHaveBeenCalled()
      expect(result.requeue).toBeTruthy()
      vi.clearAllMocks()

      // should only change state if there was error to allow register again
      ;(getFormDefinitionBySlug as Mock).mockReturnValue({
        type: FormDefinitionType.SlovenskoSkGeneric,
        pospID: 'pospIdValue',
      })
      prismaMock.forms.findUnique.mockResolvedValue({
        ...formBase,
        ginisState: GinisState.ERROR_REGISTER,
      })
      result = await service.onQueueConsumption(messageBase)
      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            ginisState: GinisState.RUNNING_REGISTER,
          },
        }),
      )
      expect(registerSpy).not.toHaveBeenCalled()
      expect(result.requeue).toBeTruthy()
    })

    it('should upload files', async () => {
      ;(getFormDefinitionBySlug as Mock).mockReturnValue({
        type: FormDefinitionType.SlovenskoSkGeneric,
        pospID: 'pospIdValue',
      })

      prismaMock.forms.findUnique.mockResolvedValue(
        createTestFormWithFiles(
          [
            createTestFile({ ginisUploadedError: false, ginisUploaded: false }),
            createTestFile({ ginisUploadedError: false, ginisUploaded: false }),
          ],
          {
            ...formBase,
            ginisState: GinisState.REGISTERED,
            ginisDocumentId: 'ginis1',
          },
        ),
      )
      const uploadSpy = vi
        .spyOn(service, 'uploadAttachments')
        .mockResolvedValue()

      // When upload for first time - just upload
      let result = await service.onQueueConsumption(messageBase)
      expect(uploadSpy).toHaveBeenCalled()
      expect(result.requeue).toBeTruthy()
      vi.clearAllMocks()

      // When one error - requeue, upload, report error
      ;(getFormDefinitionBySlug as Mock).mockReturnValue({
        type: FormDefinitionType.SlovenskoSkGeneric,
        pospID: 'pospIdValue',
      })
      prismaMock.forms.findUnique.mockResolvedValue(
        createTestFormWithFiles(
          [
            createTestFile({ ginisUploadedError: true, ginisUploaded: false }),
            createTestFile({ ginisUploadedError: false, ginisUploaded: true }),
          ],
          {
            ...formBase,
            ginisState: GinisState.RUNNING_UPLOAD_ATTACHMENTS,
            ginisDocumentId: 'ginis1',
          },
        ),
      )
      result = await service.onQueueConsumption(messageBase)
      expect(uploadSpy).toHaveBeenCalled()
      expect(result.requeue).toBeTruthy()
      vi.clearAllMocks()

      // When all errors - requeue, upload, report error
      ;(getFormDefinitionBySlug as Mock).mockReturnValue({
        type: FormDefinitionType.SlovenskoSkGeneric,
        pospID: 'pospIdValue',
      })
      prismaMock.forms.findUnique.mockResolvedValue(
        createTestFormWithFiles(
          [
            createTestFile({ ginisUploadedError: true, ginisUploaded: false }),
            createTestFile({ ginisUploadedError: true, ginisUploaded: false }),
          ],
          {
            ...formBase,
            ginisState: GinisState.RUNNING_UPLOAD_ATTACHMENTS,
            ginisDocumentId: 'ginis1',
          },
        ),
      )
      result = await service.onQueueConsumption(messageBase)
      expect(uploadSpy).toHaveBeenCalled()
      expect(result.requeue).toBeTruthy()
      vi.clearAllMocks()

      // When no more files, change to Attachments uploaded
      ;(getFormDefinitionBySlug as Mock).mockReturnValue({
        type: FormDefinitionType.SlovenskoSkGeneric,
        pospID: 'pospIdValue',
      })
      prismaMock.forms.findUnique.mockResolvedValue({
        ...formBase,
        ginisState: GinisState.RUNNING_UPLOAD_ATTACHMENTS,
        ginisDocumentId: 'ginis1',
        files: [],
      } as FormWithFiles)
      result = await service.onQueueConsumption(messageBase)
      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            ginisState: GinisState.ATTACHMENTS_UPLOADED,
            error: FormError.NONE,
          },
        }),
      )
      expect(uploadSpy).not.toHaveBeenCalled()
      expect(result.requeue).toBeTruthy()

      // When missing ginisDocumentId, skip upload
      ;(getFormDefinitionBySlug as Mock).mockReturnValue({
        type: FormDefinitionType.SlovenskoSkGeneric,
        pospID: 'pospIdValue',
      })
      prismaMock.forms.findUnique.mockResolvedValue(
        createTestFormWithFiles(
          [
            createTestFile({ ginisUploadedError: false, ginisUploaded: false }),
            createTestFile({ ginisUploadedError: false, ginisUploaded: false }),
          ],
          {
            ...formBase,
            ginisState: GinisState.RUNNING_UPLOAD_ATTACHMENTS,
          },
        ),
      )

      result = await service.onQueueConsumption(messageBase)
      expect(uploadSpy).not.toHaveBeenCalled()
      expect(result.requeue).toBeTruthy()
    })

    it('should mark as files uploaded if there are no files', async () => {
      ;(getFormDefinitionBySlug as Mock).mockReturnValue({
        type: FormDefinitionType.SlovenskoSkGeneric,
        pospID: 'pospIdValue',
      })

      prismaMock.forms.findUnique.mockResolvedValue({
        ...formBase,
        ginisState: GinisState.REGISTERED,
      })

      const uploadSpy = vi
        .spyOn(service, 'uploadAttachments')
        .mockResolvedValue()
      const result = await service.onQueueConsumption(messageBase)

      expect(result.requeue).toBeTruthy()
      expect(uploadSpy).not.toHaveBeenCalled()
      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            ginisState: GinisState.ATTACHMENTS_UPLOADED,
            error: FormError.NONE,
          },
        }),
      )
    })

    it('should assign submission if all files are uploaded', async () => {
      ;(getFormDefinitionBySlug as Mock).mockReturnValue({
        type: FormDefinitionType.SlovenskoSkGeneric,
        pospID: 'pospIdValue',
        ginisAssignment: {
          ginisNodeId: 'nodeId',
          ginisFunctionId: 'functionId',
        },
      })

      // missing ginisDocumentId
      prismaMock.forms.findUnique.mockResolvedValue({
        ...formBase,
        ginisState: GinisState.ATTACHMENTS_UPLOADED,
      })
      const assignSpy = vi
        .spyOn(service, 'assignSubmission')
        .mockResolvedValue()

      let result = await service.onQueueConsumption(messageBase)
      expect(result.requeue).toBeTruthy()
      expect(assignSpy).not.toHaveBeenCalled()

      // ginisDocumentId present
      prismaMock.forms.findUnique.mockResolvedValue({
        ...formBase,
        ginisDocumentId: 'docId',
        ginisState: GinisState.ATTACHMENTS_UPLOADED,
      })
      result = await service.onQueueConsumption(messageBase)
      expect(result.requeue).toBeTruthy()
      expect(assignSpy).toHaveBeenCalledWith('docId', 'nodeId', 'functionId')

      // If ERROR_ASSIGN_SUBMISSION, skip upload, manual intervention required

      // missing ginisDocumentId
      prismaMock.forms.findUnique.mockResolvedValue({
        ...formBase,
        ginisState: GinisState.ERROR_ASSIGN_SUBMISSION,
      })
      assignSpy.mockClear()

      result = await service.onQueueConsumption(messageBase)
      expect(result.requeue).toBeTruthy()
      expect(assignSpy).not.toHaveBeenCalled()

      // ginisDocumentId present
      prismaMock.forms.findUnique.mockResolvedValue({
        ...formBase,
        ginisDocumentId: 'docId',
        ginisState: GinisState.ERROR_ASSIGN_SUBMISSION,
      })
      result = await service.onQueueConsumption(messageBase)
      expect(result.requeue).toBeTruthy()
      expect(assignSpy).not.toHaveBeenCalled()
    })

    it('should mark as ready for processing if there is no sharepoint', async () => {
      ;(getFormDefinitionBySlug as Mock).mockReturnValue({
        type: FormDefinitionType.SlovenskoSkGeneric,
        pospID: 'pospIdValue',
      })
      prismaMock.forms.findUnique.mockResolvedValue({
        ...formBase,
        ginisState: GinisState.SUBMISSION_ASSIGNED,
      })

      const sendMailSpy = vi
        .mocked(service['mailgunService'].sendEmail)
        .mockResolvedValue()
      const sendToSharepointSpy = vi.spyOn(service['sharepointQueue'], 'add')

      let result = await service.onQueueConsumption({
        ...messageBase,
        userData: {
          firstName: 'first',
          email: null,
        },
      })
      expect(result.requeue).toBeFalsy() // all processed
      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            state: FormState.PROCESSING,
            ginisState: GinisState.FINISHED,
            error: FormError.NONE,
          },
        }),
      )
      expect(sendMailSpy).not.toHaveBeenCalled()
      expect(sendToSharepointSpy).not.toHaveBeenCalled()

      vi.clearAllMocks()
      ;(getFormDefinitionBySlug as Mock).mockReturnValue({
        type: FormDefinitionType.SlovenskoSkGeneric,
        pospID: 'pospIdValue',
      })
      prismaMock.forms.findUnique.mockResolvedValue({
        ...formBase,
        ginisState: GinisState.SUBMISSION_ASSIGNED,
      })
      result = await service.onQueueConsumption(messageBase)
      expect(result.requeue).toBeFalsy() // all processed
      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            state: FormState.PROCESSING,
            ginisState: GinisState.FINISHED,
            error: FormError.NONE,
          },
        }),
      )
      expect(sendMailSpy).toHaveBeenCalled()
      expect(sendToSharepointSpy).not.toHaveBeenCalled()
    })

    it('should send to sharepoint', async () => {
      ;(getFormDefinitionBySlug as Mock).mockReturnValue({
        type: FormDefinitionType.SlovenskoSkGeneric,
        pospID: 'pospIdValue',
        sharepointData: {
          databaseName: 'test',
          columnMap: {
            col1: {
              type: 'mag_number',
            },
          },
        },
      })
      prismaMock.forms.findUnique.mockResolvedValue({
        ...formBase,
        ginisState: GinisState.SUBMISSION_ASSIGNED,
      })

      const sendMailSpy = vi
        .mocked(service['mailgunService'].sendEmail)
        .mockResolvedValue()
      const sendToSharepointSpy = vi.spyOn(service['sharepointQueue'], 'add')

      let result = await service.onQueueConsumption({
        ...messageBase,
        userData: {
          firstName: 'first',
          email: null,
        },
      })
      expect(result.requeue).toBeFalsy() // all processed
      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            state: FormState.SENDING_TO_SHAREPOINT,
            ginisState: GinisState.FINISHED,
            error: FormError.NONE,
          },
        }),
      )
      expect(sendMailSpy).not.toHaveBeenCalled()
      expect(sendToSharepointSpy).toHaveBeenCalled()

      vi.clearAllMocks()
      ;(getFormDefinitionBySlug as Mock).mockReturnValue({
        type: FormDefinitionType.SlovenskoSkGeneric,
        pospID: 'pospIdValue',
        sharepointData: {
          databaseName: 'test',
          columnMap: {
            col1: {
              type: 'mag_number',
            },
          },
        },
      })
      prismaMock.forms.findUnique.mockResolvedValue({
        ...formBase,
        ginisState: GinisState.SUBMISSION_ASSIGNED,
      })
      result = await service.onQueueConsumption(messageBase)
      expect(result.requeue).toBeFalsy() // all processed
      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            state: FormState.SENDING_TO_SHAREPOINT,
            ginisState: GinisState.FINISHED,
            error: FormError.NONE,
          },
        }),
      )
      expect(sendMailSpy).toHaveBeenCalled()
      expect(sendToSharepointSpy).toHaveBeenCalled()
    })
  })

  describe('registerToGinis', () => {
    beforeEach(() => {
      vi.spyOn(service['ginisHelper'], 'retryWithDelay').mockImplementation(
        async (fn) => fn(),
      )

      vi.spyOn(service['ginisApiService'], 'findDocumentId').mockResolvedValue(
        'gid1',
      )
    })

    it('should update form with error after ginis error', async () => {
      vi.spyOn(
        service['ginisApiService'],
        'findDocumentId',
      ).mockRejectedValueOnce(new Error('Ginis find failed'))

      const result = await service.registerGinisDocument('formId1')

      expect(result).toBeFalsy()
      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            state: FormState.ERROR,
            error: FormError.GINIS_SEND_ERROR,
            ginisState: GinisState.ERROR_REGISTER,
          },
        }),
      )
    })

    it('should not update form after unsuccessful find', async () => {
      vi.spyOn(
        service['ginisApiService'],
        'findDocumentId',
      ).mockResolvedValueOnce(null)

      const result = await service.registerGinisDocument('formId1')

      expect(result).toBeFalsy()
      expect(prismaMock.forms['update']).not.toHaveBeenCalledWith()
    })

    it('should update form with ginis ID after success', async () => {
      const result = await service.registerGinisDocument('formId1')

      expect(result).toBeTruthy()
      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            state: FormState.DELIVERED_GINIS,
            ginisDocumentId: 'gid1',
            error: FormError.NONE,
            ginisState: GinisState.REGISTERED,
          },
        }),
      )
    })
  })

  describe('uploadAttachments', () => {
    const formMock = createTestFormWithFiles(
      [
        createTestFile({
          ginisUploaded: false,
          fileName: 'file1.pdf',
          minioFileName: 'minio-file1.pdf',
        }),
      ],
      {
        id: 'id1',
        ginisDocumentId: 'gid1',
      },
    )

    const mockStream = new Readable({
      read() {
        this.push('file content')
        this.push(null)
      },
    })

    beforeEach(() => {
      vi.spyOn(service['ginisHelper'], 'retryWithDelay').mockImplementation(
        async (fn) => fn(),
      )

      vi.spyOn(service['minioStorageService'], 'download').mockResolvedValue(
        mockStream,
      )

      vi.spyOn(service['ginisApiService'], 'uploadFile').mockResolvedValue(
        {} as SslPridatSouborPridatSoubor,
      )
    })

    it('should update form to RUNNING_UPLOAD_ATTACHMENTS', async () => {
      await service.uploadAttachments(formMock, 'mockPospID')
      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            ginisState: GinisState.RUNNING_UPLOAD_ATTACHMENTS,
          },
        }),
      )
    })

    it('should update file with error after ginis error', async () => {
      vi.spyOn(service['ginisApiService'], 'uploadFile').mockRejectedValueOnce(
        new Error('Ginis upload failed'),
      )

      const spy = vi.spyOn(prismaMock.files, 'update')
      await service.uploadAttachments(formMock, 'mockPospID')
      expect(spy).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            ginisUploadedError: true,
          },
        }),
      )
    })

    it('should update file as uploaded on success', async () => {
      const spy = vi.spyOn(prismaMock.files, 'update')
      await service.uploadAttachments(formMock, 'mockPospID')
      expect(spy).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            ginisUploaded: true,
            ginisUploadedError: false,
          },
        }),
      )
    })
  })

  describe('assignSubmission', () => {
    beforeEach(() => {
      vi.spyOn(service['ginisHelper'], 'retryWithDelay').mockImplementation(
        async (fn) => fn(),
      )

      vi.spyOn(service['ginisApiService'], 'assignDocument').mockResolvedValue({
        'Datum-zmeny': '2025-06-02T19:06:00',
      })
    })

    it('should update file to RUNNING_ASSIGN_SUBMISSION', async () => {
      await service.assignSubmission('docId', 'nodeId', 'functionId')
      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            ginisState: GinisState.RUNNING_ASSIGN_SUBMISSION,
          },
        }),
      )
    })

    it('should update form with error after ginis error', async () => {
      vi.spyOn(
        service['ginisApiService'],
        'assignDocument',
      ).mockRejectedValueOnce(new Error('Ginis assign failed'))

      await service.assignSubmission('docId', 'nodeId', 'functionId')

      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            state: FormState.ERROR,
            error: FormError.GINIS_SEND_ERROR,
            ginisState: GinisState.ERROR_ASSIGN_SUBMISSION,
          },
        }),
      )
    })

    it('should update form state after success', async () => {
      await service.assignSubmission('docId', 'nodeId', 'functionId')

      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            ginisState: GinisState.SUBMISSION_ASSIGNED,
            error: FormError.NONE,
            state: FormState.PROCESSING,
          },
        }),
      )
    })
  })

  describe('createDocument', () => {
    const formBase = createTestForm({
      id: 'formId1',
      formDataJson: { test: 'data' },
      ginisDocumentId: null,
    })

    const formDefinitionBase = createTestFormDefinitionSlovenskoSkGeneric({
      ginisDocumentTypeId: 'docType1',
    })

    const mockWflDocument = createMockGinisDocumentData()['Wfl-dokument']

    beforeEach(() => {
      vi.mocked(extractFormSubjectTechnical).mockReturnValue('Test Subject')

      vi.spyOn(service['ginisHelper'], 'retryWithDelay').mockImplementation(
        async (fn) => fn(),
      )

      vi.spyOn(service['ginisApiService'], 'createDocument').mockResolvedValue(
        'newDocId',
      )

      vi.spyOn(
        service['ginisApiService'],
        'getDocumentDetail',
      ).mockResolvedValue(
        createMockGinisDocumentData({
          'Wfl-dokument': {
            ...mockWflDocument,
            'Priznak-el-obrazu': SslWflDocumentElectronicSourceExistence.EXISTS,
          },
        }),
      )

      vi.spyOn(service['ginisApiService'], 'findDocumentId').mockResolvedValue(
        'foundDocId',
      )

      vi.spyOn(
        service['ginisApiService'],
        'createFormIdProperty',
      ).mockResolvedValue('1')

      vi.spyOn(
        service['ginisApiService'],
        'setFormIdProperty',
      ).mockResolvedValue()

      vi.spyOn(service['ginisApiService'], 'upsertContact').mockResolvedValue(
        'contactId',
      )

      vi.mocked(
        service['apiJwtTokensService'].createTechnicalAccountJwtToken,
      ).mockReturnValue('jwt-token')
    })

    it('should throw error when formDataJson is null', async () => {
      const form = { ...formBase, formDataJson: null } as Forms

      await expect(
        service.createDocument(form, formDefinitionBase),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorEnum: FormsErrorsEnum.EMPTY_FORM_DATA,
        message: `createDocument: ${FormsErrorsResponseEnum.EMPTY_FORM_DATA}`,
        console: expectStringContaining(
          `No form data json in form id: ${form.id}`,
        ),
      })
    })

    it('should create document with userExternalId only', async () => {
      const form = {
        ...formBase,
        userExternalId: 'extId1',
        mainUri: null,
      } as Forms

      vi.mocked(
        service['clientsService'].cityAccountApi
          .userIntegrationControllerGetContactAndIdInfoByExternalId,
      ).mockResolvedValue(
        createCityAccountUserApiResponseMock({
          email: 'test@example.com',
          accountType: 'fo',
          firstName: 'John',
          lastName: 'Doe',
        }),
      )

      await service.createDocument(form, formDefinitionBase)

      expect(service['ginisApiService'].upsertContact).toHaveBeenCalledWith(
        expectObjectContaining({
          type: GinContactType.PHYSICAL_ENTITY,
          email: 'test@example.com',
          firstName: 'John',
          lastName: 'Doe',
        }),
      )
      expect(service['ginisApiService'].createDocument).toHaveBeenCalled()
      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: {
            state: FormState.DELIVERED_GINIS,
            ginisDocumentId: 'newDocId',
            error: FormError.NONE,
            ginisState: GinisState.REGISTERED,
          },
        }),
      )
    })

    it('should create document with mainUri only (natural person)', async () => {
      const form = {
        ...formBase,
        userExternalId: null,
        mainUri: 'uri://test',
      } as Forms

      vi.mocked(
        service['clientsService'].slovenskoSkApi.apiIamIdentitiesSearchPost,
      ).mockResolvedValue(
        createSlovenskoSkIdentitiesApiResponseMock([
          {
            type: 'natural_person',
            uri: 'uri://test',
            emails: [{ address: 'test@example.com' }],
            natural_person: {
              given_names: ['John'],
              family_names: [{ value: 'Doe', primary: true }],
            },
          },
        ]),
      )

      await service.createDocument(form, formDefinitionBase)

      expect(service['ginisApiService'].upsertContact).toHaveBeenCalledWith(
        expectObjectContaining({
          type: GinContactType.PHYSICAL_ENTITY,
          uri: 'uri://test',
          email: 'test@example.com',
          firstName: 'John',
          lastName: 'Doe',
        }),
      )
    })

    it('should create document with mainUri only (corporate body)', async () => {
      const form = {
        ...formBase,
        userExternalId: null,
        mainUri: 'uri://test',
      } as Forms

      vi.mocked(
        service['clientsService'].slovenskoSkApi.apiIamIdentitiesSearchPost,
      ).mockResolvedValue(
        createSlovenskoSkIdentitiesApiResponseMock([
          {
            type: 'legal_entity',
            uri: 'uri://test',
            emails: [{ address: 'test@example.com' }],
            corporate_body: {
              name: 'Test Company',
              cin: '12345678',
            },
          },
        ]),
      )

      await service.createDocument(form, formDefinitionBase)

      expect(service['ginisApiService'].upsertContact).toHaveBeenCalledWith(
        expectObjectContaining({
          type: GinContactType.LEGAL_ENTITY,
          uri: 'uri://test',
          email: 'test@example.com',
          name: 'Test Company',
          ico: '12345678',
        }),
      )
    })

    it('should merge contact params from userExternalId and mainUri', async () => {
      const form = {
        ...formBase,
        userExternalId: 'extId1',
        mainUri: 'uri://test',
      } as Forms

      vi.mocked(
        service['clientsService'].cityAccountApi
          .userIntegrationControllerGetContactAndIdInfoByExternalId,
      ).mockResolvedValue(
        createCityAccountUserApiResponseMock({
          email: 'external@example.com',
          accountType: 'fo',
          firstName: 'External',
          lastName: 'User',
        }),
      )

      vi.mocked(
        service['clientsService'].slovenskoSkApi.apiIamIdentitiesSearchPost,
      ).mockResolvedValue(
        createSlovenskoSkIdentitiesApiResponseMock([
          {
            type: 'natural_person',
            uri: 'uri://test',
            emails: [{ address: 'uri@example.com' }],
            natural_person: {
              given_names: ['John'],
              family_names: [{ value: 'Doe', primary: true }],
            },
          },
        ]),
      )

      await service.createDocument(form, formDefinitionBase)

      expect(service['ginisApiService'].upsertContact).toHaveBeenCalledWith(
        expectObjectContaining({
          type: GinContactType.PHYSICAL_ENTITY,
          email: 'external@example.com', // email from userExternalId should be kept
          firstName: 'John', // extracted from URI natural_person data
          lastName: 'Doe', // extracted from URI natural_person data
          uri: 'uri://test',
        }),
      )
    })

    it('should skip upsertContact when no contact information available', async () => {
      const form = {
        ...formBase,
        userExternalId: null,
        mainUri: null,
      } as Forms

      await service.createDocument(form, formDefinitionBase)

      expect(service['ginisApiService'].upsertContact).not.toHaveBeenCalled()
      expect(service['ginisApiService'].createDocument).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.anything(),
        undefined, // senderId should be undefined
      )
    })

    it('should not create a document second time if it already exists in ginis', async () => {
      const form = {
        ...formBase,
        ginisDocumentId: 'existingDocId',
      } as Forms

      await service.createDocument(form, formDefinitionBase)

      expect(service['ginisApiService'].createDocument).not.toHaveBeenCalled()
      expect(prismaMock.forms['update']).toHaveBeenCalledWith(
        expectObjectContaining({
          data: expectObjectContaining({
            ginisDocumentId: 'existingDocId',
          }),
        }),
      )
    })

    it('should assign reference number if not present', async () => {
      vi.spyOn(
        service['ginisApiService'],
        'getDocumentDetail',
      ).mockResolvedValue(
        createMockGinisDocumentData({
          'Cj-dokumentu': undefined,
          'Wfl-dokument': {
            ...mockWflDocument,
            'Priznak-el-obrazu': SslWflDocumentElectronicSourceExistence.EXISTS, // skip uploading sopurce document,
          },
        }),
      )

      vi.spyOn(
        service['ginisApiService'],
        'assignReferenceNumber',
      ).mockResolvedValue()

      await service.createDocument(formBase, formDefinitionBase)

      expect(
        service['ginisApiService'].assignReferenceNumber,
      ).toHaveBeenCalledWith('newDocId')
    })

    it('should set formId property when document not found by formId', async () => {
      vi.spyOn(service['ginisApiService'], 'findDocumentId').mockResolvedValue(
        'differentDocId',
      ) // different from created

      await service.createDocument(formBase, formDefinitionBase)

      expect(
        service['ginisApiService'].createFormIdProperty,
      ).toHaveBeenCalledWith('newDocId')
      expect(service['ginisApiService'].setFormIdProperty).toHaveBeenCalledWith(
        'newDocId',
        '1',
        'formId1',
      )
    })

    it('should not set formId property when it is already set and document can be found by formId', async () => {
      vi.spyOn(service['ginisApiService'], 'findDocumentId').mockResolvedValue(
        'newDocId',
      ) // same as created

      await service.createDocument(formBase, formDefinitionBase)

      expect(
        service['ginisApiService'].createFormIdProperty,
      ).not.toHaveBeenCalled()
      expect(
        service['ginisApiService'].setFormIdProperty,
      ).not.toHaveBeenCalled()
    })

    it('should throw error when mainUri is missing in extractContactParamsFromUri', async () => {
      const form = {
        ...formBase,
        userExternalId: null,
        mainUri: null,
      } as Forms

      await expect(
        service.extractContactParamsFromUri(form),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorEnum: FormsErrorsEnum.FORM_DATA_INVALID,
        message: `fetchContactByUri: ${FormsErrorsResponseEnum.FORM_DATA_INVALID}: Form uri not found in form. Form id: ${form.id}`,
      })
    })

    it('should throw error when userExternalId is missing in extractContactParamsFromExternalId', async () => {
      const form = {
        ...formBase,
        userExternalId: null,
      } as Forms

      await expect(
        service.extractContactParamsFromExternalId(form),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorEnum: FormsErrorsEnum.FORM_DATA_INVALID,
        message: `extractContactParamsFromExternalId: ${FormsErrorsResponseEnum.FORM_DATA_INVALID}: External id not found in form. Form id: ${form.id}`,
      })
    })

    it('should throw error when contact not found in nases', async () => {
      const form = {
        ...formBase,
        userExternalId: null,
        mainUri: 'uri://test',
      } as Forms

      vi.mocked(
        service['clientsService'].slovenskoSkApi.apiIamIdentitiesSearchPost,
      ).mockResolvedValue(createSlovenskoSkIdentitiesApiResponseMock([]))

      await expect(
        service.createDocument(form, formDefinitionBase),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorEnum: FormsErrorsEnum.FORM_DATA_INVALID,
        message: `fetchContactByUri: ${FormsErrorsResponseEnum.FORM_DATA_INVALID}: Form uri not found in nases.`,
        console: { formId: form.id },
      })
    })

    it('should throw error when multiple contacts found in nases', async () => {
      const form = {
        ...formBase,
        userExternalId: null,
        mainUri: 'uri://test',
      } as Forms

      vi.mocked(
        service['clientsService'].slovenskoSkApi.apiIamIdentitiesSearchPost,
      ).mockResolvedValue(
        createSlovenskoSkIdentitiesApiResponseMock([
          { type: 'natural_person' },
          { type: 'natural_person' },
        ]),
      )

      await expect(
        service.createDocument(form, formDefinitionBase),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorEnum: FormsErrorsEnum.FORM_DATA_INVALID,
        message: `fetchContactByUri: ${FormsErrorsResponseEnum.FORM_DATA_INVALID}: Multiple results found for form uri.`,
        console: { formId: form.id },
      })
    })

    it('should throw error when contact info not found in city account', async () => {
      const userExternalId = 'extId1'
      const form = {
        ...formBase,
        userExternalId,
        mainUri: null,
      } as Forms

      vi.mocked(
        service['clientsService'].cityAccountApi
          .userIntegrationControllerGetContactAndIdInfoByExternalId,
      ).mockResolvedValue(createEmptyCityAccountUserApiResponseMock())

      await expect(
        service.createDocument(form, formDefinitionBase),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.NOT_FOUND,
        errorEnum: FormsErrorsEnum.CITY_ACCOUNT_USER_GET_ERROR,
        message: `extractContactParamsFromExternalId: ${FormsErrorsResponseEnum.CITY_ACCOUNT_USER_GET_ERROR}: Contact info not found in city account for external id: ${userExternalId}. Form id: ${form.id}`,
      })
    })

    it('should handle legal entity from userExternalId', async () => {
      const form = {
        ...formBase,
        userExternalId: 'extId1',
        mainUri: null,
      } as Forms

      vi.mocked(
        service['clientsService'].cityAccountApi
          .userIntegrationControllerGetContactAndIdInfoByExternalId,
      ).mockResolvedValue(
        createCityAccountUserApiResponseMock({
          email: 'test@example.com',
          accountType: 'po',
          name: 'Company Name',
          ico: '87654321',
        }),
      )

      await service.createDocument(form, formDefinitionBase)

      expect(service['ginisApiService'].upsertContact).toHaveBeenCalledWith(
        expectObjectContaining({
          type: GinContactType.LEGAL_ENTITY,
          name: 'Company Name',
          ico: '87654321',
        }),
      )
    })

    it('should handle self-employed entity from userExternalId', async () => {
      const form = {
        ...formBase,
        userExternalId: 'extId1',
        mainUri: null,
      } as Forms

      vi.mocked(
        service['clientsService'].cityAccountApi
          .userIntegrationControllerGetContactAndIdInfoByExternalId,
      ).mockResolvedValue(
        createCityAccountUserApiResponseMock({
          email: 'test@example.com',
          accountType: 'fo-p',
          name: 'Self Employed',
          ico: '11223344',
        }),
      )

      await service.createDocument(form, formDefinitionBase)

      expect(service['ginisApiService'].upsertContact).toHaveBeenCalledWith(
        expectObjectContaining({
          type: GinContactType.SELF_EMPLOYED_ENTITY,
          name: 'Self Employed',
          ico: '11223344',
        }),
      )
    })

    it('should upload XML source file when electronic source does not exist', async () => {
      const mockXmlObject = { root: { data: 'test' } }
      const mockXmlString =
        '<?xml version="1.0"?><root><data>test</data></root>'

      vi.spyOn(
        service['ginisApiService'],
        'getDocumentDetail',
      ).mockResolvedValue(
        createMockGinisDocumentData({
          'Wfl-dokument': {
            ...mockWflDocument,
            'Priznak-el-obrazu':
              SslWflDocumentElectronicSourceExistence.DOES_NOT_EXIST,
          },
        }),
      )

      vi.mocked(
        service['convertService'].convertJsonToXmlObjectForForm,
      ).mockResolvedValue(mockXmlObject)
      vi.mocked(buildSlovenskoSkXml).mockReturnValue(mockXmlString)

      vi.spyOn(service['ginisApiService'], 'uploadFile').mockResolvedValue(
        createMock<SslPridatSouborPridatSoubor>({}),
      )

      await service.createDocument(formBase, formDefinitionBase)

      expect(
        service['convertService'].convertJsonToXmlObjectForForm,
      ).toHaveBeenCalledWith(formBase)
      expect(buildSlovenskoSkXml).toHaveBeenCalledWith(mockXmlObject, {
        headless: false,
        pretty: false,
      })
      expect(service['ginisApiService'].uploadFile).toHaveBeenCalledWith(
        'newDocId',
        `source_form_${formBase.id}.xml`,
        expect.any(Readable),
        SslFileUploadType.SOURCE,
      )
    })

    it('should not upload XML source file when electronic source exists', async () => {
      vi.spyOn(
        service['ginisApiService'],
        'getDocumentDetail',
      ).mockResolvedValue(
        createMockGinisDocumentData({
          'Wfl-dokument': {
            ...mockWflDocument,
            'Priznak-el-obrazu': SslWflDocumentElectronicSourceExistence.EXISTS,
          },
        }),
      )

      vi.mocked(
        service['convertService'].convertJsonToXmlObjectForForm,
      ).mockResolvedValue({})

      vi.spyOn(service['ginisApiService'], 'uploadFile').mockResolvedValue(
        createMock<SslPridatSouborPridatSoubor>({}),
      )

      await service.createDocument(formBase, formDefinitionBase)

      expect(
        service['convertService'].convertJsonToXmlObjectForForm,
      ).not.toHaveBeenCalled()
      expect(service['ginisApiService'].uploadFile).not.toHaveBeenCalled()
    })
  })

  describe('sanitizeEmployeeContactParams', () => {
    it('should transform contact params when ico is Bratislava-OKM', () => {
      const contactParams: GinContactParams = {
        type: GinContactType.LEGAL_ENTITY,
        ico: 'Bratislava-OKM',
        email: 'john.doe@bratislava.sk',
        name: 'John Doe',
      }

      const result = service.sanitizeEmployeeContactParams(contactParams)

      expect(result).toEqual({
        type: GinContactType.LEGAL_ENTITY,
        ico: undefined,
        email: 'john.doe@bratislava.sk',
        name: 'OSO - john.doe',
      })
    })

    it('should transform contact params when ico is BA-SNB', () => {
      const contactParams: GinContactParams = {
        type: GinContactType.LEGAL_ENTITY,
        ico: 'BA-SNB',
        email: 'jane.smith@example.com',
        name: 'Bratislava',
      }

      const result = service.sanitizeEmployeeContactParams(contactParams)

      expect(result).toEqual({
        type: GinContactType.LEGAL_ENTITY,
        ico: undefined,
        email: 'jane.smith@example.com',
        name: 'SNB/SSV - jane.smith',
      })
    })

    it('should return original contact params when ico is undefined (physical entity)', () => {
      const contactParams: GinContactParams = {
        type: GinContactType.PHYSICAL_ENTITY,
        ico: undefined,
        email: 'user@example.com',
        firstName: 'John',
        lastName: 'Doe',
        birthNumber: '9001011234',
      }

      const result = service.sanitizeEmployeeContactParams(contactParams)

      expect(result).toEqual(contactParams)
    })

    it('should return original contact params when ico is a regular number', () => {
      const contactParams: GinContactParams = {
        type: GinContactType.LEGAL_ENTITY,
        ico: '12345678',
        email: 'company@example.com',
        name: 'Test Company',
      }

      const result = service.sanitizeEmployeeContactParams(contactParams)

      expect(result).toEqual(contactParams)
    })

    it('should return original contact params when ico is other string', () => {
      const contactParams: GinContactParams = {
        type: GinContactType.LEGAL_ENTITY,
        ico: 'BA-UNSPECIFIED',
        email: 'other@example.com',
        name: 'Other Company',
      }

      const result = service.sanitizeEmployeeContactParams(contactParams)

      expect(result).toEqual(contactParams)
    })

    it('should handle undefined email when sanitizing employee contact params', () => {
      const contactParams: GinContactParams = {
        type: GinContactType.LEGAL_ENTITY,
        ico: 'Bratislava-OKM',
        email: undefined,
        name: 'John Doe',
      }

      const result = service.sanitizeEmployeeContactParams(contactParams)

      expect(result).toEqual({
        type: GinContactType.LEGAL_ENTITY,
        ico: undefined,
        email: undefined,
        name: 'OSO - undefined',
      })
    })
  })
})
