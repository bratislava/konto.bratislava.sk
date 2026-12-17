import { ErrorFactoryService, LineLoggerService } from '@bratislava/log-nest'
import { createMock } from '@golevelup/ts-vitest'
import {
  FormDefinitionSlovenskoSk,
  FormDefinitionType,
} from '@konto-shared/forms/definitions/formDefinitionTypes'
import { Test, TestingModule } from '@nestjs/testing'

import prismaMock from '../../test/singleton'
import { testJsonData } from '../__tests__/constants'
import { createTestForm } from '../__tests__/factories/form.factory'
import ClientsService from '../clients/clients.service'
import BaConfigService from '../config/ba-config.service'
import ConvertService from '../convert/convert.service'
import FilesHelper from '../files/files.helper'
import FilesService from '../files/files.service'
import FormValidatorRegistryService from '../form-validator-registry/form-validator-registry.service'
import FormsService from '../forms/forms.service'
import { FormAccessService } from '../forms-v2/services/form-access.service'
import { MinioStorageService } from '../minio-storage/minio-storage.service'
import PrismaService from '../prisma/prisma.service'
import ScannerClientService from '../scanner-client/scanner-client.service'
import { PDF_EXPORT_FILE_NAME } from '../utils/files'
import ConvertPdfService from './convert-pdf.service'

vi.mock('../files/files.service')

describe('ConvertPdfService', () => {
  let convertPdfService: ConvertPdfService
  let filesHelper: FilesHelper
  let convertService: ConvertService
  // mocks the part of other services we're using
  const putObject = vi.fn()
  putObject.mockResolvedValue(true)
  const generatePdf = vi.fn()
  generatePdf.mockResolvedValue(true)

  // TODO create factories for test data
  const formId = 'fake-form-id'
  const pospId = 'fake-posp-id'
  const expectedPdfExportPathWithoutBucket = `${pospId}/${formId}/${PDF_EXPORT_FILE_NAME}`
  const expectedPdfExportPath = `calmav-clean-bucket/${expectedPdfExportPathWithoutBucket}`
  const fakeFile = {
    id: 'fake-data',
    pospId: 'fake-data',
    formId: 'fake-data',
    scannerId: null,
    minioFileName: 'fake-data',
    fileName: 'fake-data',
    fileSize: 1,
    status: 'SAFE',
    ginisOrder: null,
    ginisUploaded: false,
    ginisUploadedError: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    slotId: 'fake-slot',
  } as const

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LineLoggerService,
        {
          provide: FormValidatorRegistryService,
          useValue: createMock<FormValidatorRegistryService>(),
        },
        FormsService,
        FilesService,
        {
          provide: MinioStorageService,
          useValue: { client: () => ({ putObject }) },
        },
        ConvertPdfService,
        { provide: ConvertService, useValue: { generatePdf } },
        FilesHelper,
        {
          provide: BaConfigService,
          useValue: {
            files: { mimeTypeWhitelist: 'a b c' },
            minio: {
              buckets: {
                safe: 'calmav-clean-bucket',
                infected: 'infected-bucket',
                unscanned: 'unscanned-bucket',
              },
            },
            tokens: { jwtSecret: 'test-secret' },
            scannerBackend: {
              url: 'http://localhost:3001',
              username: 'user1',
              password: 'pass',
            },
          },
        },
        ScannerClientService,
        { provide: ClientsService, useValue: createMock<ClientsService>() },
        ErrorFactoryService,
        { provide: PrismaService, useValue: prismaMock },
        {
          provide: FormAccessService,
          useValue: createMock<FormAccessService>(),
        },
      ],
    }).compile()
    convertPdfService = module.get<ConvertPdfService>(ConvertPdfService)
    filesHelper = module.get<FilesHelper>(FilesHelper)
    convertService = module.get<ConvertService>(ConvertService)

    prismaMock.forms.findUnique.mockResolvedValue(
      createTestForm({ id: formId, formDataJson: testJsonData }),
    )

    // mocks default of not finding an existing file when uploading
    prismaMock.files.findMany.mockResolvedValue([])
    prismaMock.files.create.mockResolvedValue(fakeFile)
    prismaMock.files.update.mockResolvedValue(fakeFile)
    convertService.generatePdf = vi
      .fn()
      .mockResolvedValue(expectedPdfExportPath)

    filesHelper.upsertFileByUid = vi.fn().mockResolvedValue(fakeFile)
  })

  it('should be defined', () => {
    expect(convertPdfService).toBeDefined()
  })

  describe('convert pdf', () => {
    it('calls all services it depends on and does not explode in the process', async () => {
      const filePath = await convertPdfService.createPdfImageInFormFiles(
        formId,
        {
          type: FormDefinitionType.SlovenskoSkGeneric,
          pospID: pospId,
        } as FormDefinitionSlovenskoSk,
      )
      expect(filePath).toBe(expectedPdfExportPath)

      expect(putObject).toHaveBeenCalled()

      expect(convertService.generatePdf).toHaveBeenCalled()
      expect(filesHelper.upsertFileByUid).toHaveBeenCalled()
    })
  })

  // TODO test createOdfImageInFormFiles
})
