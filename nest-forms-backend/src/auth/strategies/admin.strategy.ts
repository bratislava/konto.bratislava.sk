import { Injectable } from '@nestjs/common'
import { PassportStrategy } from '@nestjs/passport'
import { timingSafeStringEqual } from 'konto-shared/crypto'
import Strategy from 'passport-headerapikey'

import BaConfigService from '../../config/ba-config.service'

@Injectable()
export default class AdminStrategy extends PassportStrategy(
  Strategy,
  'admin-strategy',
) {
  constructor(private readonly baConfigService: BaConfigService) {
    super({ header: 'apiKey', prefix: '' }, false)
  }

  validate(apiKey: string): boolean {
    const secretKey = this.baConfigService.tokens.adminAppSecret

    return timingSafeStringEqual(secretKey, apiKey)
  }
}
