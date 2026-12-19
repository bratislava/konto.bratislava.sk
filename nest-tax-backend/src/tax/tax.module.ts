import { Module } from '@nestjs/common'

import ClientsModule from '../clients/clients.module'
import { PrismaModule } from '../prisma/prisma.module'
import { QrCodeModule } from '../qrcode/qrcode.module'
import { TaxService } from './tax.service'
import { TaxControllerV2 } from './tax.v2.controller'

@Module({
  imports: [PrismaModule, ClientsModule, QrCodeModule],
  providers: [TaxService],
  exports: [TaxService],
  controllers: [TaxControllerV2],
})
export class TaxModule {}
