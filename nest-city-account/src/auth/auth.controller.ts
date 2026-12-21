import { LogAllowList } from '@bratislava/log-nest'
import { Controller, Get, HttpCode, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'

import { User } from '../utils/decorators/request.decorator'
import { CognitoGetUserDataWithTier } from '../utils/global-dtos/cognito.dto'
import { CognitoGuard } from './guards/cognito.guard'

@ApiTags('Auth')
@ApiBearerAuth()
@Controller('auth')
@LogAllowList({ idUser: true, sub: true })
export class AuthController {
  @HttpCode(200)
  @ApiOperation({
    summary: 'Check if user is authorized',
  })
  @ApiResponse({
    status: 200,
    description: 'Return data from cognito',
    type: CognitoGetUserDataWithTier,
  })
  @UseGuards(CognitoGuard)
  @Get('user')
  login(@User() user: CognitoGetUserDataWithTier): CognitoGetUserDataWithTier {
    return user
  }
}
