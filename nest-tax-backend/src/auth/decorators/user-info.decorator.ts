import { ErrorEnum, ErrorFactoryService } from '@bratislava/log-nest'
import { createParamDecorator, ExecutionContext } from '@nestjs/common'

import alertReporting from '../../utils/constants/error.alerts'
import {
  BratislavaUserDto,
  RequestWithBratislavaUser,
} from '../../utils/global-dtos/city-account.dto'

/** The user from city-account, put on the request by `VerifiedPhysicalPersonGuard`. */
export const BratislavaUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): BratislavaUserDto => {
    const { bratislavaUser } = ctx
      .switchToHttp()
      .getRequest<RequestWithBratislavaUser>()
    if (!bratislavaUser) {
      throw new ErrorFactoryService({
        alertReporting,
      }).InternalServerErrorException({
        errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
        message:
          '@BratislavaUser() is used on an endpoint without VerifiedPhysicalPersonGuard',
      })
    }
    return bratislavaUser
  },
)
