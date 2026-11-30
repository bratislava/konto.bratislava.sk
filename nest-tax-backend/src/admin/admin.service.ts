import {
  ErrorEnum,
  ErrorFactoryService,
  LineLoggerService,
} from '@bratislava/log-nest'
import { Injectable } from '@nestjs/common'

import { BloomreachService } from '../bloomreach/bloomreach.service'
import { TaxType } from '../generated/prisma/client'
import { ResponseCreatedAlreadyCreatedDto } from '../noris/dtos/response.dto'
import { NorisService } from '../noris/noris.service'
import { NorisTaxPayment } from '../noris/types/noris.types'
import { PrismaService } from '../prisma/prisma.service'
import { getTaxDefinitionByType } from '../tax-definitions/getTaxDefinitionByType'
import { addSlashToBirthNumber } from '../utils/functions/birthNumber'
import { CityAccountSubservice } from '../utils/subservices/cityaccount.subservice'
import {
  DateRangeDto,
  NorisRequestGeneral,
  RequestAdminCreateTestingTaxDto,
  RequestAdminDeleteTaxDto,
} from './dtos/requests.dto'
import { CreateBirthNumbersResponseDto } from './dtos/responses.dto'

@Injectable()
export class AdminService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly cityAccountSubservice: CityAccountSubservice,
    private readonly bloomreachService: BloomreachService,
    private readonly norisService: NorisService,
    private readonly errorFactoryService: ErrorFactoryService,
    private readonly logger: LineLoggerService,
  ) {}

  async loadDataFromNoris(
    taxType: TaxType,
    year: number,
    birthNumbers: string[],
  ): Promise<CreateBirthNumbersResponseDto> {
    return this.norisService.getAndProcessNewNorisTaxDataByBirthNumberAndYear(
      taxType,
      year,
      birthNumbers,
      { suppressEmail: false },
    )
  }

  async updateDataFromNoris(
    taxType: TaxType,
    year: number,
    birthNumbers: string[],
  ) {
    return this.norisService.getNorisTaxDataByBirthNumberAndYearAndUpdateExistingRecords(
      taxType,
      year,
      birthNumbers,
    )
  }

  async updatePaymentsFromNoris(
    norisRequest: NorisRequestGeneral,
  ): Promise<ResponseCreatedAlreadyCreatedDto> {
    const norisPaymentData: NorisTaxPayment[] =
      norisRequest.type === 'fromToDate'
        ? await this.norisService.getPaymentDataFromNoris(norisRequest.data)
        : await this.norisService.getPaymentDataFromNorisByVariableSymbols(
            norisRequest.data,
          )
    return this.norisService.updatePaymentsFromNorisWithData(norisPaymentData)
  }

  /**
   * This function pulls overpayments from Noris and updates the local database.
   * ⚠️ **Warning:** This function will not send email to the user.
   * @param data - The date range to pull overpayments from Noris.
   * @returns The number of created and already created overpayments.
   */
  async updateOverpaymentsDataFromNorisByDateRange(
    data: DateRangeDto,
  ): Promise<ResponseCreatedAlreadyCreatedDto> {
    return this.norisService.updateOverpaymentsDataFromNorisByDateRange(data, {
      suppressEmail: true,
    })
  }

  /**
   * Creates a testing tax record with specified details for development and testing purposes.
   * @WARNING! This tax should be removed after testing, with the endpoint `delete-testing-tax`.
   */
  async createTestingTax(
    { year, norisData }: RequestAdminCreateTestingTaxDto,
    taxType: TaxType,
  ): Promise<void> {
    const taxAdministrator =
      await this.prismaService.taxAdministrator.findFirst({})
    if (!taxAdministrator) {
      throw this.errorFactoryService.InternalServerErrorException({
        errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
        message: 'No tax administrator found in the database',
        console: { year, taxType },
      })
    }

    const taxesByVariableSymbolExist = await this.prismaService.tax.findFirst({
      where: {
        variableSymbol: norisData.variableSymbol,
      },
    })

    if (taxesByVariableSymbolExist) {
      throw this.errorFactoryService.InternalServerErrorException({
        errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
        message: 'Tax with this variable symbol already exists',
        console: {
          existingTaxId: taxesByVariableSymbolExist.id,
          existingTaxPayerId: taxesByVariableSymbolExist.taxPayerId,
          year,
          taxType,
        },
      })
    }

    // Get tax definition for the tax type
    const taxDefinition = getTaxDefinitionByType(taxType)
    const mockTaxRecord = taxDefinition.createTestingTaxMock(
      norisData,
      taxAdministrator,
      year,
    )

    // Process the mock data to create the testing tax
    const { birthNumbers } = await this.norisService.processNorisTaxData(
      taxType,
      [mockTaxRecord],
      year,
      {
        prepareOnly: false,
        ignoreBatchLimit: true,
        suppressEmail: false,
      },
    )

    if (!birthNumbers.includes(norisData.fakeBirthNumber)) {
      throw this.errorFactoryService.UnprocessableEntityException({
        errorEnum: ErrorEnum.UNPROCESSABLE_ENTITY_ERROR,
        message:
          'Testing tax was not created. The birth number has no city account user, a tax of this type and year already exists for it, or the import failed.',
        console: { variableSymbol: norisData.variableSymbol, year, taxType },
      })
    }
  }

  async deleteTax({
    year,
    birthNumber,
    taxType,
    order,
  }: RequestAdminDeleteTaxDto): Promise<void> {
    const birthNumberWithSlash = addSlashToBirthNumber(birthNumber, {
      year,
      taxType,
      order,
    })
    const taxPayer = await this.prismaService.taxPayer.findUnique({
      where: {
        birthNumber: birthNumberWithSlash,
      },
    })
    if (!taxPayer) {
      throw this.errorFactoryService.InternalServerErrorException({
        errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
        message: 'Tax payer not found',
        console: { year, taxType, order },
      })
    }

    const tax = await this.prismaService.tax.findUnique({
      where: {
        taxPayerId_type_year_order: {
          taxPayerId: taxPayer.id,
          type: taxType,
          year,
          order,
        },
      },
    })
    if (!tax) {
      throw this.errorFactoryService.InternalServerErrorException({
        errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
        message: 'Tax not found',
        console: { taxPayerId: taxPayer.id, year, taxType, order },
      })
    }

    await this.prismaService.tax.delete({
      where: {
        taxPayerId_type_year_order: {
          taxPayerId: taxPayer.id,
          type: taxType,
          year,
          order,
        },
      },
    })

    const userDataFromCityAccount =
      await this.cityAccountSubservice.getUserDataAdmin(birthNumber, {
        taxPayerId: taxPayer.id,
      })
    if (!userDataFromCityAccount) {
      return
    }

    const bloomreachResponse = await this.bloomreachService.trackEventTax(
      {
        year,
        amount: 0,
        delivery_method: null,
        tax_type: taxType,
        order,
        suppress_email: false,
      },
      userDataFromCityAccount.externalId ?? undefined,
    )
    if (!bloomreachResponse) {
      this.logger.error(
        this.errorFactoryService.InternalServerErrorException({
          errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
          message: `Error in send Tax data to Bloomreach for tax payer with ID ${taxPayer.id} and year ${year}`,
          console: {
            taxId: tax.id,
            externalId: userDataFromCityAccount.externalId,
            taxType,
            order,
          },
        }),
      )
    }
  }
}
