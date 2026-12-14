import { LogAllowList } from '@bratislava/log-nest'
import { Body, Controller, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger'

import { AdminGuard } from '../auth/guards/admin.guard'
import {
  DeactivateAccountResponseDto,
  MarkDeceasedAccountResponseDto,
} from '../user/dtos/user-modification-response.dto'
import { VerificationDataForUserResponseDto } from '../user-verification/dtos/verification-response.dto'
import { AdminService } from './admin.service'
import {
  ManuallyVerifyUserRequestDto,
  MarkDeceasedAccountRequestDto,
} from './dtos/requests.admin.dto'
import {
  FillCognitoTierResponseDto,
  OnlySuccessDto,
  UserVerifyState,
} from './dtos/responses.admin.dto'

@ApiTags('ADMIN')
@Controller('admin')
@ApiSecurity('apiKey')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @HttpCode(200)
  @ApiOperation({
    summary: 'Will activate one time sync of all users from cognito to db at 3am ',
    description:
      'This endpoint is intended to be used manually to trigger a sync of all users from cognito and then call getOrCreate for each user.',
  })
  @ApiOkResponse({})
  @UseGuards(AdminGuard)
  @Get('activate-sync-cognito-to-db')
  async syncCognitoToDb(): Promise<void> {
    await this.adminService.activateSyncCognitoToDb()
  }

  // TODO(#1802): Remove once the identity verification source of truth (#1802) is deployed to prod.
  @HttpCode(200)
  @ApiOperation({
    summary: '[internal] Fill the NULL cognitoTier from Cognito',
    description:
      '⚠️ Temporary (#1802): run once in every environment before deploying #1802. Fills the NULL `cognitoTier` of users and legal persons with a birth number from Cognito, so the #1802 migration finds every verified account. Safe to run again.',
  })
  @ApiOkResponse({ type: FillCognitoTierResponseDto })
  @UseGuards(AdminGuard)
  @Post('fill-cognito-tier')
  async fillCognitoTier(): Promise<FillCognitoTierResponseDto> {
    return this.adminService.fillCognitoTier()
  }

  @HttpCode(200)
  @ApiOperation({
    summary: "Get user's verify state",
    description: 'Return the state of user verifying.',
  })
  @ApiOkResponse({
    type: UserVerifyState,
  })
  @UseGuards(AdminGuard)
  // TODO: email is PII and shouldn't be a path param - it lands unredacted in every log
  // line via `originalUrl`, which `@LogAllowList`/`@LogRedact` can't reach. Move to body/query.
  @Get('status/user/:email')
  async checkUserVerifyState(@Param('email') email: string): Promise<UserVerifyState> {
    const result = await this.adminService.checkUserVerifyState(email.toLowerCase())
    return result
  }

  @HttpCode(200)
  @ApiOperation({
    summary: 'Deactivate user account',
    description: 'Deactivates user account in cognito and deletes personal info from database.',
  })
  @ApiOkResponse({
    type: DeactivateAccountResponseDto,
  })
  @UseGuards(AdminGuard)
  @Get('deactivate/:externalId')
  async deactivateAccount(
    @Param('externalId') externalId: string
  ): Promise<DeactivateAccountResponseDto> {
    const response = await this.adminService.deactivateAccount(externalId)
    return response
  }

  @HttpCode(200)
  @ApiOperation({
    summary: 'Mark accounts as deceased',
    description:
      'This endpoint is intended to be used manually when a person is reported as deceased. When called, it deactivates the user account in cognito and marks it as deceased.',
  })
  @ApiOkResponse({
    type: MarkDeceasedAccountResponseDto,
  })
  @UseGuards(AdminGuard)
  @Patch('mark-deceased')
  async markAccountsAsDeceasedByBirthnumber(
    @Body() data: MarkDeceasedAccountRequestDto
  ): Promise<MarkDeceasedAccountResponseDto> {
    const response = await this.adminService.markAccountsAsDeceased(data.birthNumbers)
    return response
  }

  @HttpCode(200)
  @ApiOperation({
    summary: 'Get verification data for user.',
    description:
      'Returns data used for verification by identity card for given user in the last month.',
  })
  @ApiResponse({
    status: 200,
    description: 'All data used for verification for this user in the last month.',
    type: VerificationDataForUserResponseDto,
  })
  @UseGuards(AdminGuard)
  // TODO: email is PII and shouldn't be a path param - it lands unredacted in every log
  // line via `originalUrl`, which `@LogAllowList`/`@LogRedact` can't reach. Move to body/query.
  @Get('user/id-card-verification-data/:email')
  async getVerificationDataForUser(
    @Param('email') email: string
  ): Promise<VerificationDataForUserResponseDto> {
    const result = await this.adminService.getVerificationDataForUser(email)
    return result
  }

  @HttpCode(200)
  @ApiOperation({
    summary: 'Manually verify user.',
    description:
      'Manually verify user, or legal person (depending on data in cognito), with provided data like birth number etc.',
  })
  @ApiResponse({
    status: 200,
    description: 'Success if all was updated accordingly.',
    type: OnlySuccessDto,
  })
  @UseGuards(AdminGuard)
  @LogAllowList({ ico: true })
  // TODO: email is PII and shouldn't be a path param - it lands unredacted in every log
  // line via `originalUrl`, which `@LogAllowList`/`@LogRedact` can't reach. Move to body/query.
  @Post('user/verify-manually/:email')
  async verifyUserManually(
    @Param('email') email: string,
    @Body() data: ManuallyVerifyUserRequestDto
  ): Promise<OnlySuccessDto> {
    const result = await this.adminService.manuallyVerifyUser(email, data)
    return result
  }
}
