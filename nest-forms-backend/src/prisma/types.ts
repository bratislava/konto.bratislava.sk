import type { FormSignature as _FormSignature } from '@konto-shared/forms/signer/signature'
import type { FormSummary as _FormSummary } from '@konto-shared/forms/summary/summary'
import type { GenericObjectType } from '@rjsf/utils' with {
  'resolution-mode': 'import',
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- necessary for Prisma JSON types
  namespace PrismaJson {
    type FormDataJson = GenericObjectType

    type FormSummary = _FormSummary

    type FormSignature = _FormSignature
  }
}
