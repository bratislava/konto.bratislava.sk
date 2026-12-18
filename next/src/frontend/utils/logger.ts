import {
  ConsoleInstrumentation,
  ErrorsInstrumentation,
  Faro,
  initializeFaro,
} from '@grafana/faro-web-sdk'
import pino from 'pino'

import { environment } from '@/src/environment'
import { isBrowser, isProductionDeployment } from '@/src/frontend/utils/general'

export const stringifyForLog = (value: unknown) => {
  try {
    return JSON.stringify(value)
  } catch (error) {
    return `<value of type ${typeof value} is not serializable: ${error instanceof Error ? error.message : 'unknown reason'}>`
  }
}

let mutableFaro: Faro | null = null

const sendLogsToFaro = isProductionDeployment()
// logs must be serialized when pushed to faro
const serializeLogs = isProductionDeployment()
const mutableLogger = pino({
  // Errors are logged under `err`, e.g. `logger.error({ err: error }, 'message')`. Node pino
  // serializes `err` by default, but the browser build serializes only an Error passed as a whole
  // argument, so `transmit` would send Faro `{}` instead of its message and stack. Other values
  // pass through as they are: the browser serializer would split a thrown string into characters.
  serializers: {
    err: (value: unknown) => (value instanceof Error ? pino.stdSerializers.err(value) : value),
  },
  browser: {
    asObject: serializeLogs,
    transmit: sendLogsToFaro
      ? {
          send(_level, logEvent) {
            mutableFaro?.api.pushLog([stringifyForLog(logEvent)])
          },
        }
      : undefined,
  },
})

// no remote logging in local development
if (isBrowser() && environment.nodeEnv === 'production') {
  mutableFaro = initializeFaro({
    url: 'https://faro.bratislava.sk/collect',
    apiKey: environment.faroSecret,
    instrumentations: [new ErrorsInstrumentation(), new ConsoleInstrumentation()],
    app: {
      name: 'city-account-next',
      version: '1.0.0',
      // merges together dev and staging, but we don't care
      environment: isProductionDeployment() ? 'production' : 'staging',
    },
  })
}

// done like this to comply with eslint's import/no-mutable-exports
const logger = mutableLogger
export const faro = mutableFaro

export default logger
