import { Module } from '@nestjs/common'
import { PassportModule } from '@nestjs/passport'

import { AdminStrategy } from '../auth/strategies/admin.strategy'
import { BloomreachModule } from '../bloomreach/bloomreach.module'
import { IdentityVerificationModule } from '../identity-verification/identity-verification.module'
import { NorisModule } from '../noris/noris.module'
import { PrismaModule } from '../prisma/prisma.module'
import { UserController } from './user.controller'
import { UserIntegrationController } from './user.integration.controller'
import { UserService } from './user.service'
import { UserDataSubservice } from './utils/subservice/user-data.subservice'

@Module({
  imports: [
    PassportModule,
    PrismaModule,
    BloomreachModule,
    NorisModule,
    IdentityVerificationModule,
  ],
  providers: [UserService, UserDataSubservice, AdminStrategy],
  exports: [UserService],
  controllers: [UserController, UserIntegrationController],
})
export class UserModule {}
