import { Module } from '@nestjs/common'
import { PassportModule } from '@nestjs/passport'

import { AdminStrategy } from '../auth/strategies/admin.strategy'
import { BloomreachModule } from '../bloomreach/bloomreach.module'
import { NorisModule } from '../noris/noris.module'
import { PrismaModule } from '../prisma/prisma.module'
import { IdentityVerificationService } from './identity-verification.service'
import { UserController } from './user.controller'
import { UserIntegrationController } from './user.integration.controller'
import { UserService } from './user.service'
import { UserDataSubservice } from './utils/subservice/user-data.subservice'

@Module({
  imports: [PassportModule, PrismaModule, BloomreachModule, NorisModule],
  providers: [UserService, UserDataSubservice, IdentityVerificationService, AdminStrategy],
  exports: [UserService, IdentityVerificationService],
  controllers: [UserController, UserIntegrationController],
})
export class UserModule {}
