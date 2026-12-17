import { createParamDecorator, ExecutionContext } from '@nestjs/common'

import { CognitoGetUserDataWithTier } from '../global-dtos/cognito.dto'

export const User = createParamDecorator(
  (data: keyof CognitoGetUserDataWithTier | undefined, ctx: ExecutionContext): unknown => {
    const request = ctx.switchToHttp().getRequest<{ user: CognitoGetUserDataWithTier }>()
    const user = request.user
    return data ? user[data] : user
  }
)
