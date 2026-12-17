import { LogAllowList } from '@bratislava/log-nest'
import {
  Body,
  Controller,
  HttpCode,
  ParseEnumPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common'
import {
  ApiInternalServerErrorResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiSecurity,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger'

import { AdminGuard } from '../auth/guards/admin.guard'
import { NotProductionGuard } from '../auth/guards/not-production.guard'
import { TaxType } from '../generated/prisma/client'
import { ResponseCreatedAlreadyCreatedDto } from '../noris/dtos/response.dto'
import { AdminService } from './admin.service'
import {
  DateRangeDto,
  RequestAdminCreateTestingTaxDto,
  RequestAdminDeleteTaxDto,
  RequestPostNorisLoadDataDto,
  RequestPostNorisPaymentDataLoadDto,
} from './dtos/requests.dto'
import { CreateBirthNumbersResponseDto } from './dtos/responses.dto'

@ApiTags('Admin')
@Controller('admin')
@ApiSecurity('apiKey')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @HttpCode(200)
  @ApiOperation({
    summary: 'Loads new data from Noris.',
    description:
      'Loads new data from Noris by birth numbers and year, and saves it to our database.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Birth numbers of tax payers, whose taxes were successfully loaded from Noris.',
    type: CreateBirthNumbersResponseDto,
  })
  @UseGuards(AdminGuard)
  @LogAllowList({ year: true, taxType: true, options: true })
  @Post('create-data-from-noris')
  async loadDataFromNoris(
    @Body() data: RequestPostNorisLoadDataDto,
  ): Promise<CreateBirthNumbersResponseDto> {
    const { taxType, year, birthNumbers } = data
    return this.adminService.loadDataFromNoris(taxType, year, birthNumbers)
  }

  @HttpCode(200)
  @ApiOperation({
    summary: 'Updates data from Noris.',
    description:
      'Updates existing taxes with new data from Noris by birth numbers and year, and saves it to our database.',
  })
  @ApiResponse({
    status: 200,
    description: 'Number of records updated in Noris',
  })
  @UseGuards(AdminGuard)
  @LogAllowList({ year: true, taxType: true, options: true, updated: true })
  @Post('update-data-from-noris')
  async updateDataFromNoris(
    @Body() data: RequestPostNorisLoadDataDto,
  ): Promise<{ updated: number }> {
    const { taxType, year, birthNumbers } = data
    return this.adminService.updateDataFromNoris(taxType, year, birthNumbers)
  }

  @HttpCode(200)
  @ApiOperation({
    summary: 'Integrate Paid for day from - to.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Integrate Paid for day from Noris to our database from date of last integration to today',
    type: ResponseCreatedAlreadyCreatedDto,
  })
  @UseGuards(AdminGuard)
  @LogAllowList({
    year: true,
    fromDate: true,
    toDate: true,
    overPayments: true,
    created: true,
    alreadyCreated: true,
  })
  @Post('payments-from-noris')
  async updatePaymentsFromNoris(
    @Body() data: RequestPostNorisPaymentDataLoadDto,
  ): Promise<ResponseCreatedAlreadyCreatedDto> {
    return this.adminService.updatePaymentsFromNoris({
      type: 'fromToDate',
      data,
    })
  }

  @HttpCode(200)
  @ApiOperation({
    summary: 'Pull overpayments from Noris for a specified date range.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Pulls payment records with overpayments from Noris database to local database for the specified date range. Creates new records and updates existing ones that have changed.',
    type: ResponseCreatedAlreadyCreatedDto,
  })
  @UseGuards(AdminGuard)
  @LogAllowList({
    fromDate: true,
    toDate: true,
    created: true,
    alreadyCreated: true,
  })
  @Post('overpayments-from-noris')
  async updateOverpaymentsFromNoris(
    @Body() data: DateRangeDto,
  ): Promise<ResponseCreatedAlreadyCreatedDto> {
    return this.adminService.updateOverpaymentsDataFromNorisByDateRange(data)
  }

  @HttpCode(200)
  @ApiOperation({
    summary: 'Create a testing tax record',
    description:
      'Creates a testing tax record with specified details for development and testing purposes',
  })
  @ApiOkResponse({
    description: 'Testing tax record created successfully',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'Testing tax was not created, e.g. the birth number has no city account user',
  })
  @ApiInternalServerErrorResponse({
    description: 'Internal server error',
  })
  @UseGuards(AdminGuard)
  @UseGuards(NotProductionGuard)
  @LogAllowList({ year: true })
  @Post('create-testing-tax')
  async createTestingTax(
    @Body() request: RequestAdminCreateTestingTaxDto,
    @Query('taxType', new ParseEnumPipe(TaxType)) taxType: TaxType,
  ): Promise<void> {
    await this.adminService.createTestingTax(request, taxType)
  }

  @HttpCode(200)
  @ApiOperation({
    summary: 'Delete a tax record',
    description: 'Deletes a tax record for a specific birth number and year',
  })
  @ApiOkResponse({
    description: 'Tax record deleted successfully',
  })
  @ApiInternalServerErrorResponse({
    description: 'Internal server error or tax payer not found',
  })
  @UseGuards(AdminGuard)
  @LogAllowList({ year: true, taxType: true, order: true })
  @Post('delete-tax')
  async deleteTax(@Body() request: RequestAdminDeleteTaxDto): Promise<void> {
    await this.adminService.deleteTax(request)
  }
}
