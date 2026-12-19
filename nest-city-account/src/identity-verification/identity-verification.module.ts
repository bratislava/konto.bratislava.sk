import { Module } from '@nestjs/common'

import { PrismaModule } from '../prisma/prisma.module'
import { IdentityVerificationService } from './identity-verification.service'

@Module({
  imports: [PrismaModule],
  providers: [IdentityVerificationService],
  exports: [IdentityVerificationService],
})
export class IdentityVerificationModule {}
