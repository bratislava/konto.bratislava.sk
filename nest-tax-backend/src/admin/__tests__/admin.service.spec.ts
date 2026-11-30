import {
  ErrorEnum,
  ErrorFactoryService,
  LineLoggerService,
} from '@bratislava/log-nest'
import { createMock } from '@golevelup/ts-vitest'
import { HttpStatus } from '@nestjs/common'
import { Test, TestingModule } from '@nestjs/testing'

import prismaMock from '../../../test/singleton'
import { createTestTax } from '../../__tests__/factories/tax.factory'
import { createTestTaxPayer } from '../../__tests__/factories/taxPayer.factory'
import { BloomreachService } from '../../bloomreach/bloomreach.service'
import { TaxType } from '../../generated/prisma/client'
import { NorisService } from '../../noris/noris.service'
import { PrismaService } from '../../prisma/prisma.service'
import alertReporting from '../../utils/constants/error.alerts'
import { CityAccountSubservice } from '../../utils/subservices/cityaccount.subservice'
import { AdminService } from '../admin.service'
import {
  NorisRequestGeneral,
  RequestAdminCreateTestingTaxDto,
  RequestAdminCreateTestingTaxNorisData,
} from '../dtos/requests.dto'

describe('AdminService', () => {
  const errorFactoryService = new ErrorFactoryService({ alertReporting })
  let adminService: AdminService
  let norisService: NorisService
  let logger: LineLoggerService

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: LineLoggerService,
          useValue: createMock<LineLoggerService>(),
        },
        AdminService,
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
        {
          provide: CityAccountSubservice,
          useValue: createMock<CityAccountSubservice>(),
        },
        {
          provide: BloomreachService,
          useValue: createMock<BloomreachService>(),
        },
        {
          provide: NorisService,
          useValue: createMock<NorisService>(),
        },
        { provide: ErrorFactoryService, useValue: errorFactoryService },
      ],
    }).compile()

    adminService = module.get<AdminService>(AdminService)
    norisService = module.get<NorisService>(NorisService)
    logger = module.get(LineLoggerService)
  })

  it('should be defined', () => {
    expect(adminService).toBeDefined()
  })

  describe('updatePaymentsFromNoris', () => {
    it('should call getPaymentDataFromNoris if `type` is `fromToDate`', async () => {
      const request: NorisRequestGeneral = {
        type: 'fromToDate',
        data: {
          year: 2025,
          fromDate: '2022-1-1',
          toDate: '2022-1-2',
          overPayments: false,
        },
      }

      const getPaymentDataFromNorisSpy = vi
        .mocked(norisService.getPaymentDataFromNoris)
        .mockResolvedValue([
          {
            variabilny_symbol: 'mock-1',
            uhrazeno: 1,
            datum_posledni_platby: new Date(),
          },
        ])

      const getPaymentDataFromNorisByVariableSymbolsSpy = vi
        .mocked(norisService.getPaymentDataFromNorisByVariableSymbols)
        .mockResolvedValue([
          {
            variabilny_symbol: 'mock-2',
            uhrazeno: 1,
            datum_posledni_platby: new Date(),
          },
        ])

      const updatePaymentsFromNorisWithDataSpy = vi.mocked(
        norisService.updatePaymentsFromNorisWithData,
      )

      await adminService.updatePaymentsFromNoris(request)

      expect(getPaymentDataFromNorisSpy).toHaveBeenCalled()
      expect(getPaymentDataFromNorisByVariableSymbolsSpy).not.toHaveBeenCalled()
      expect(updatePaymentsFromNorisWithDataSpy).toHaveBeenCalledWith([
        {
          variabilny_symbol: 'mock-1',
          uhrazeno: 1,
          datum_posledni_platby: expect.any(Date) as Date,
        },
      ])
    })

    it('should call getPaymentDataFromNorisByVariableSymbols if `type` is `variableSymbols`', async () => {
      const request: NorisRequestGeneral = {
        type: 'variableSymbols',
        data: {
          years: [2025],
          variableSymbols: ['0101010101'],
        },
      }

      const getPaymentDataFromNorisSpy = vi
        .mocked(norisService.getPaymentDataFromNoris)
        .mockResolvedValue([
          {
            variabilny_symbol: 'mock-1',
            uhrazeno: 1,
            datum_posledni_platby: new Date(),
          },
        ])

      const getPaymentDataFromNorisByVariableSymbolsSpy = vi
        .mocked(norisService.getPaymentDataFromNorisByVariableSymbols)
        .mockResolvedValue([
          {
            variabilny_symbol: 'mock-2',
            uhrazeno: 1,
            datum_posledni_platby: new Date(),
          },
        ])

      const updatePaymentsFromNorisWithDataSpy = vi.mocked(
        norisService.updatePaymentsFromNorisWithData,
      )

      await adminService.updatePaymentsFromNoris(request)

      expect(getPaymentDataFromNorisSpy).not.toHaveBeenCalled()
      expect(getPaymentDataFromNorisByVariableSymbolsSpy).toHaveBeenCalled()
      expect(updatePaymentsFromNorisWithDataSpy).toHaveBeenCalledWith([
        {
          variabilny_symbol: 'mock-2',
          uhrazeno: 1,
          datum_posledni_platby: expect.any(Date) as Date,
        },
      ])
    })
  })

  describe('updateOverPaymentsFromNoris', () => {
    it('should suppress emails', async () => {
      const data = {
        fromDate: new Date('1970-1-1'),
        toDate: new Date('1970-1-2'),
      }
      const norisUpdateOverpaymentsDataFromNorisByDateRangeSpy = vi.mocked(
        norisService.updateOverpaymentsDataFromNorisByDateRange,
      )

      await adminService.updateOverpaymentsDataFromNorisByDateRange(data)

      expect(
        norisUpdateOverpaymentsDataFromNorisByDateRangeSpy,
      ).toHaveBeenCalledWith(data, { suppressEmail: true })
    })
  })
  describe('createTestingTax', () => {
    const mockTaxAdministrator = {
      name: 'John Doe',
      id: 123,
      createdAt: new Date('1970-1-1'),
      updatedAt: new Date('1970-1-1'),
      externalId: 'mock-external-id',
      phoneNumber: '00421900000000',
      email: 'mock@email.com',
    }

    const mockNorisData: RequestAdminCreateTestingTaxNorisData = {
      variableSymbol: 'mock-vs',
      fakeBirthNumber: '0123456789',
      nameSurname: 'John Doe',
      taxTotal: '300.04',
      alreadyPaid: 10.99,
      dateTaxRuling: new Date('1970-1-1'),
      isCancelled: false,
    }
    const mockRequest: RequestAdminCreateTestingTaxDto = {
      norisData: mockNorisData,
      year: 1970,
    }

    it('should create testing tax successfully for DZN type', async () => {
      prismaMock.tax.findFirst.mockResolvedValue(null)
      const processNorisTaxData = vi
        .mocked(norisService.processNorisTaxData)
        .mockResolvedValue({ birthNumbers: [mockNorisData.fakeBirthNumber] })
      prismaMock.taxAdministrator.findFirst.mockResolvedValue(
        mockTaxAdministrator,
      )

      await adminService.createTestingTax(mockRequest, TaxType.DZN)

      const processNorisTaxDataCallAgs = processNorisTaxData.mock.calls[0]
      const taxTypeCalled = processNorisTaxDataCallAgs[0]
      const norisDataCalled = processNorisTaxDataCallAgs[1]
      const yearCalled = processNorisTaxDataCallAgs[2]
      const optionsCalled = processNorisTaxDataCallAgs[3]

      expect(taxTypeCalled).toBe(TaxType.DZN)
      expect(
        parseFloat(norisDataCalled[0].SPL4_1.replace(',', '.')) +
          parseFloat(norisDataCalled[0].SPL4_2.replace(',', '.')) +
          parseFloat(norisDataCalled[0].SPL4_3.replace(',', '.')),
      ).toEqual(parseFloat(mockNorisData.taxTotal.replace(',', '.')))
      expect(Array.isArray(norisDataCalled)).toBe(true)
      expect(yearCalled).toBe(1970)
      expect(optionsCalled).toStrictEqual({
        prepareOnly: false,
        ignoreBatchLimit: true,
        suppressEmail: false,
      })
      expect(norisDataCalled[0].SPL4_4).toBe('')
    })

    it('should create testing tax successfully for KO type', async () => {
      prismaMock.tax.findFirst.mockResolvedValue(null)
      const processNorisTaxData = vi
        .mocked(norisService.processNorisTaxData)
        .mockResolvedValue({ birthNumbers: [mockNorisData.fakeBirthNumber] })
      prismaMock.taxAdministrator.findFirst.mockResolvedValue(
        mockTaxAdministrator,
      )

      await adminService.createTestingTax(mockRequest, TaxType.KO)

      const processNorisTaxDataCallAgs = processNorisTaxData.mock.calls[0]
      const taxTypeCalled = processNorisTaxDataCallAgs[0]
      const norisDataCalled = processNorisTaxDataCallAgs[1]
      const yearCalled = processNorisTaxDataCallAgs[2]
      const optionsCalled = processNorisTaxDataCallAgs[3]

      expect(taxTypeCalled).toBe(TaxType.KO)
      expect(
        parseFloat(norisDataCalled[0].SPL4_1.replace(',', '.')) +
          parseFloat(norisDataCalled[0].SPL4_2.replace(',', '.')) +
          parseFloat(norisDataCalled[0].SPL4_3.replace(',', '.')) +
          parseFloat(norisDataCalled[0].SPL4_4.replace(',', '.')),
      ).toEqual(parseFloat(mockNorisData.taxTotal.replace(',', '.')))
      expect(parseFloat(norisDataCalled[0].SPL4_4.replace(',', '.'))).not.toBe(
        0,
      )
      expect(Array.isArray(norisDataCalled)).toBe(true)
      expect(yearCalled).toBe(1970)
      expect(optionsCalled).toStrictEqual({
        prepareOnly: false,
        ignoreBatchLimit: true,
        suppressEmail: false,
      })
    })

    it('should throw UnprocessableEntityException without alert when the import creates no tax', async () => {
      prismaMock.tax.findFirst.mockResolvedValue(null)
      prismaMock.taxAdministrator.findFirst.mockResolvedValue(
        mockTaxAdministrator,
      )
      vi.mocked(norisService.processNorisTaxData).mockResolvedValue({
        birthNumbers: [],
      })

      await expect(
        adminService.createTestingTax(mockRequest, TaxType.DZN),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorEnum: ErrorEnum.UNPROCESSABLE_ENTITY_ERROR,
        message:
          'Testing tax was not created. The birth number has no city account user, a tax of this type and year already exists for it, or the import failed.',
        console: {
          variableSymbol: mockNorisData.variableSymbol,
          year: 1970,
          taxType: TaxType.DZN,
        },
      })
    })

    it('should throw InternalServerErrorException when no tax administrator found', async () => {
      prismaMock.taxAdministrator.findFirst.mockResolvedValue(null)

      await expect(
        adminService['createTestingTax'](
          { year: 1970, norisData: mockNorisData },
          TaxType.DZN,
        ),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
        message: 'No tax administrator found in the database',
        console: { year: 1970, taxType: TaxType.DZN },
        alert: true,
      })

      expect(prismaMock.taxAdministrator.findFirst).toHaveBeenCalledWith({})
    })

    it('should throw InternalServerErrorException when tax with variable symbol already exists', async () => {
      prismaMock.taxAdministrator.findFirst.mockResolvedValue(
        mockTaxAdministrator,
      )
      prismaMock.tax.findFirst.mockResolvedValue(
        createTestTax({
          id: 1,
          variableSymbol: mockNorisData.variableSymbol,
        }),
      )

      await expect(
        adminService['createTestingTax'](
          { year: 1970, norisData: mockNorisData },
          TaxType.DZN,
        ),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
        message: 'Tax with this variable symbol already exists',
        console: {
          existingTaxId: 1,
          existingTaxPayerId: 1,
          year: 1970,
          taxType: TaxType.DZN,
        },
        alert: true,
      })

      expect(prismaMock.tax.findFirst).toHaveBeenCalledWith({
        where: {
          variableSymbol: mockNorisData.variableSymbol,
        },
      })
    })
  })

  describe('deleteTax', () => {
    const mockBirthNumber = '0101010101'
    const mockBirthNumberWithSlash = '010101/0101'
    const mockYear = 2024
    const mockTaxType = TaxType.DZN
    const mockOrder = 1

    const mockTaxPayer = createTestTaxPayer({
      id: 1,
      birthNumber: mockBirthNumberWithSlash,
    })

    const mockTax = createTestTax({
      id: 100,
      taxPayerId: mockTaxPayer.id,
      year: mockYear,
      type: mockTaxType,
      order: mockOrder,
      variableSymbol: 'VS123',
      amount: 500,
    })

    const mockCityAccountUser = {
      externalId: 'external-123',
      birthNumber: mockBirthNumber,
      email: 'test@example.com',
      userAttribute: {},
    }

    it('should successfully delete tax and send Bloomreach event', async () => {
      prismaMock.taxPayer.findUnique.mockResolvedValue(mockTaxPayer)
      prismaMock.tax.findUnique.mockResolvedValue(mockTax)
      prismaMock.tax.delete.mockResolvedValue(mockTax)

      const getUserDataAdminSpy = vi
        .mocked(adminService['cityAccountSubservice'].getUserDataAdmin)
        .mockResolvedValue(mockCityAccountUser)

      const trackEventTaxSpy = vi
        .mocked(adminService['bloomreachService'].trackEventTax)
        .mockResolvedValue(true)

      await adminService.deleteTax({
        birthNumber: mockBirthNumber,
        year: mockYear,
        taxType: mockTaxType,
        order: mockOrder,
      })

      expect(prismaMock.taxPayer.findUnique).toHaveBeenCalledWith({
        where: {
          birthNumber: mockBirthNumberWithSlash,
        },
      })

      expect(prismaMock.tax.findUnique).toHaveBeenCalledWith({
        where: {
          taxPayerId_type_year_order: {
            taxPayerId: mockTaxPayer.id,
            year: mockYear,
            type: mockTaxType,
            order: mockOrder,
          },
        },
      })

      expect(prismaMock.tax.delete).toHaveBeenCalledWith({
        where: {
          taxPayerId_type_year_order: {
            taxPayerId: mockTaxPayer.id,
            year: mockYear,
            type: mockTaxType,
            order: mockOrder,
          },
        },
      })

      expect(getUserDataAdminSpy).toHaveBeenCalledWith(mockBirthNumber, {
        taxPayerId: 1,
      })

      expect(trackEventTaxSpy).toHaveBeenCalledWith(
        {
          year: mockYear,
          amount: 0,
          delivery_method: null,
          tax_type: mockTaxType,
          order: mockOrder,
          suppress_email: false,
        },
        mockCityAccountUser.externalId,
      )
    })

    it('should throw InternalServerErrorException when tax payer not found', async () => {
      prismaMock.taxPayer.findUnique.mockResolvedValue(null)

      await expect(
        adminService.deleteTax({
          birthNumber: mockBirthNumber,
          year: mockYear,
          taxType: mockTaxType,
          order: mockOrder,
        }),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
        message: 'Tax payer not found',
        console: { year: 2024, taxType: 'DZN', order: 1 },
        alert: true,
      })

      expect(prismaMock.taxPayer.findUnique).toHaveBeenCalledWith({
        where: {
          birthNumber: mockBirthNumberWithSlash,
        },
      })

      expect(prismaMock.tax.findUnique).not.toHaveBeenCalled()
      expect(prismaMock.tax.delete).not.toHaveBeenCalled()
    })

    it('should throw InternalServerErrorException when tax not found', async () => {
      prismaMock.taxPayer.findUnique.mockResolvedValue(mockTaxPayer)
      prismaMock.tax.findUnique.mockResolvedValue(null)

      await expect(
        adminService.deleteTax({
          birthNumber: mockBirthNumber,
          year: mockYear,
          taxType: mockTaxType,
          order: mockOrder,
        }),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
        message: 'Tax not found',
        console: { taxPayerId: 1, year: 2024, taxType: 'DZN', order: 1 },
        alert: true,
      })

      expect(prismaMock.taxPayer.findUnique).toHaveBeenCalledWith({
        where: {
          birthNumber: mockBirthNumberWithSlash,
        },
      })

      expect(prismaMock.tax.findUnique).toHaveBeenCalledWith({
        where: {
          taxPayerId_type_year_order: {
            taxPayerId: mockTaxPayer.id,
            year: mockYear,
            type: mockTaxType,
            order: mockOrder,
          },
        },
      })

      expect(prismaMock.tax.delete).not.toHaveBeenCalled()
    })

    it('should return early when city account user not found', async () => {
      prismaMock.taxPayer.findUnique.mockResolvedValue(mockTaxPayer)
      prismaMock.tax.findUnique.mockResolvedValue(mockTax)
      prismaMock.tax.delete.mockResolvedValue(mockTax)

      const getUserDataAdminSpy = vi
        .mocked(adminService['cityAccountSubservice'].getUserDataAdmin)
        .mockResolvedValue(null)

      const trackEventTaxSpy = vi.mocked(
        adminService['bloomreachService'].trackEventTax,
      )

      await adminService.deleteTax({
        birthNumber: mockBirthNumber,
        year: mockYear,
        taxType: mockTaxType,
        order: mockOrder,
      })

      expect(prismaMock.tax.delete).toHaveBeenCalled()
      expect(getUserDataAdminSpy).toHaveBeenCalledWith(mockBirthNumber, {
        taxPayerId: 1,
      })
      expect(trackEventTaxSpy).not.toHaveBeenCalled()
    })

    it('should log error when Bloomreach tracking fails but still complete deletion', async () => {
      prismaMock.taxPayer.findUnique.mockResolvedValue(mockTaxPayer)
      prismaMock.tax.findUnique.mockResolvedValue(mockTax)
      prismaMock.tax.delete.mockResolvedValue(mockTax)

      vi.mocked(
        adminService['cityAccountSubservice'].getUserDataAdmin,
      ).mockResolvedValue(mockCityAccountUser)

      vi.mocked(
        adminService['bloomreachService'].trackEventTax,
      ).mockResolvedValue(false)

      await adminService.deleteTax({
        birthNumber: mockBirthNumber,
        year: mockYear,
        taxType: mockTaxType,
        order: mockOrder,
      })

      expect(prismaMock.tax.delete).toHaveBeenCalled()
      expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
        expect.toMatchLogNestError({
          errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
          message: `Error in send Tax data to Bloomreach for tax payer with ID ${mockTaxPayer.id} and year ${mockYear}`,
        }),
      )
    })

    it('should handle city account user without externalId', async () => {
      prismaMock.taxPayer.findUnique.mockResolvedValue(mockTaxPayer)
      prismaMock.tax.findUnique.mockResolvedValue(mockTax)
      prismaMock.tax.delete.mockResolvedValue(mockTax)

      const cityAccountUserWithoutExternalId = {
        ...mockCityAccountUser,
        externalId: null,
      }

      vi.mocked(
        adminService['cityAccountSubservice'].getUserDataAdmin,
      ).mockResolvedValue(cityAccountUserWithoutExternalId)

      const trackEventTaxSpy = vi
        .mocked(adminService['bloomreachService'].trackEventTax)
        .mockResolvedValue(true)

      await adminService.deleteTax({
        birthNumber: mockBirthNumber,
        year: mockYear,
        taxType: mockTaxType,
        order: mockOrder,
      })

      expect(trackEventTaxSpy).toHaveBeenCalledWith(
        {
          year: mockYear,
          amount: 0,
          delivery_method: null,
          tax_type: mockTaxType,
          order: mockOrder,
          suppress_email: false,
        },
        undefined,
      )
    })

    it('should use composite unique key for finding and deleting tax', async () => {
      prismaMock.taxPayer.findUnique.mockResolvedValue(mockTaxPayer)
      prismaMock.tax.findUnique.mockResolvedValue(mockTax)
      prismaMock.tax.delete.mockResolvedValue(mockTax)

      vi.mocked(
        adminService['cityAccountSubservice'].getUserDataAdmin,
      ).mockResolvedValue(null)

      await adminService.deleteTax({
        birthNumber: mockBirthNumber,
        year: mockYear,
        taxType: mockTaxType,
        order: mockOrder,
      })

      const expectedCompositeKey = {
        taxPayerId_type_year_order: {
          taxPayerId: mockTaxPayer.id,
          year: mockYear,
          type: mockTaxType,
          order: mockOrder,
        },
      }

      expect(prismaMock.tax.findUnique).toHaveBeenCalledWith({
        where: expectedCompositeKey,
      })

      expect(prismaMock.tax.delete).toHaveBeenCalledWith({
        where: expectedCompositeKey,
      })
    })

    it('should send correct data to Bloomreach with amount 0 and null delivery_method', async () => {
      prismaMock.taxPayer.findUnique.mockResolvedValue(mockTaxPayer)
      prismaMock.tax.findUnique.mockResolvedValue(mockTax)
      prismaMock.tax.delete.mockResolvedValue(mockTax)

      vi.mocked(
        adminService['cityAccountSubservice'].getUserDataAdmin,
      ).mockResolvedValue(mockCityAccountUser)

      const trackEventTaxSpy = vi
        .mocked(adminService['bloomreachService'].trackEventTax)
        .mockResolvedValue(true)

      await adminService.deleteTax({
        birthNumber: mockBirthNumber,
        year: mockYear,
        taxType: mockTaxType,
        order: mockOrder,
      })

      expect(trackEventTaxSpy).toHaveBeenCalledWith(
        {
          amount: 0,
          delivery_method: null,
          year: mockYear,
          tax_type: mockTaxType,
          order: mockOrder,
          suppress_email: false,
        },
        'external-123',
      )
    })
  })
})
