import { ParsedUrlQuery } from 'node:querystring'

import { FormDefinition } from '@konto-shared/forms/definitions/formDefinitionTypes'
import { createSingleUseValidatorRegistry } from '@konto-shared/forms/form-utils/validatorRegistry'
import { getSummaryJsonNode } from '@konto-shared/forms/summary-json/getSummaryJsonNode'
import { GenericObjectType } from '@rjsf/utils'

import { STEP_QUERY_PARAM_KEY } from '@/src/components/forms/useFormCurrentStepIndex'
import { STEP_QUERY_PARAM_VALUE_SUMMARY } from '@/src/frontend/utils/formState'

const validatorRegistry = createSingleUseValidatorRegistry()

export const getInitialSummaryJson = (
  query: ParsedUrlQuery,
  formDefinition: FormDefinition,
  formData: GenericObjectType,
) => {
  // Getting the summary JSON is expensive, therefore it is worth checking if it is actually needed.
  if (query[STEP_QUERY_PARAM_KEY] !== STEP_QUERY_PARAM_VALUE_SUMMARY) {
    return null
  }

  return getSummaryJsonNode({ schema: formDefinition.schema, formData, validatorRegistry })
}
