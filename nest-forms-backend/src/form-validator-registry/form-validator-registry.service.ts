import {
  BaRjsfValidatorRegistry,
  createSingleUseValidatorRegistry,
} from '@konto-shared/forms/form-utils/validatorRegistry'
import { Injectable } from '@nestjs/common'

@Injectable()
export default class FormValidatorRegistryService {
  private readonly validatorRegistry: BaRjsfValidatorRegistry

  constructor() {
    this.validatorRegistry = createSingleUseValidatorRegistry()
  }

  getRegistry(): BaRjsfValidatorRegistry {
    return this.validatorRegistry
  }
}
