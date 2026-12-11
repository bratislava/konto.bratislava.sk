import { validateEnvironmentVariables } from '@konto-shared/utils/env'

import BaConfig from './ba-config'
import EnvironmentVariables from './environment-variables'

let instance: BaConfig | null = null

export default function getBaConfigInstance(): BaConfig {
  if (!instance) {
    const validatedEnvVariables = validateEnvironmentVariables(
      EnvironmentVariables,
      process.env,
    )
    instance = new BaConfig(validatedEnvVariables)
  }

  return instance
}
