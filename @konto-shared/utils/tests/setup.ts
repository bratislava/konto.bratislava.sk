import { logNestMatchers } from '@bratislava/log-nest/testing'
import { expect } from 'vitest'

expect.extend(logNestMatchers)
