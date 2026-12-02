import {
  DEFAULT_ID_PREFIX,
  DEFAULT_ID_SEPARATOR,
  ERRORS_KEY,
  GenericObjectType,
  getByPath,
  GlobalFormOptions,
  RJSFValidationError,
  toFieldPathId,
  toPath,
  ValidationData,
} from '@rjsf/utils'

import {
  SummaryJsonArray,
  SummaryJsonField,
  SummaryJsonFieldOrArray,
  SummaryJsonStep,
  SummaryJsonType,
} from './summaryJsonTypes'

export type SummaryJsonErrorItem = {
  /** The field or array with the error, its `id` is the id of the field in the form. */
  node: SummaryJsonField | SummaryJsonArray
  /** Titles of the array items the node is in, outermost first, e.g. `['Lokalita č. 1']`. */
  arrayItemTitles: string[]
  /** The first error of the node. The form displays all of them next to the field. */
  error: RJSFValidationError
}

/**
 * `getSummaryJson` renders the form with the default options, so the ids of the summary JSON are built with them.
 */
const globalFormOptions: GlobalFormOptions = {
  idPrefix: DEFAULT_ID_PREFIX,
  idSeparator: DEFAULT_ID_SEPARATOR,
}

/**
 * Lists the fields and arrays of the summary JSON steps that the form displays an error for, in the order of the form.
 *
 * An error is matched to the node by the id RJSF gives the field at the path of the error. The errors of anything the
 * steps don't display are left out, e.g. of a field hidden by a condition that changed after the validation, or the error
 * of a failed condition, which belongs to the object with the condition.
 *
 * RJSF keeps the list of errors until the next validation, but as soon as a field changes, it removes the field's errors
 * from `errorSchema`, which hides them in the form. Only the errors still in `errorSchema` are listed, so the list follows
 * the form.
 */
export const getSummaryJsonErrorItems = (
  steps: SummaryJsonStep[],
  { errors, errorSchema }: ValidationData<GenericObjectType>,
): SummaryJsonErrorItem[] => {
  const errorsById = new Map<string, RJSFValidationError>()
  errors.forEach((error) => {
    const path = toPath(error.property ?? '')
    const displayedErrors = getByPath<string[] | undefined>(errorSchema, [...path, ERRORS_KEY])
    const { $id } = toFieldPathId('', globalFormOptions, path)
    if (displayedErrors?.length && !errorsById.has($id)) {
      errorsById.set($id, error)
    }
  })

  const items: SummaryJsonErrorItem[] = []
  const visit = (nodes: SummaryJsonFieldOrArray[], arrayItemTitles: string[]) => {
    nodes.forEach((node) => {
      const error = errorsById.get(node.id)
      if (error) {
        items.push({ node, arrayItemTitles, error })
      }

      if (node.type === SummaryJsonType.Array) {
        node.items.forEach((item) => visit(item.children, [...arrayItemTitles, item.title]))
      }
    })
  }
  steps.forEach((step) => visit(step.children, []))

  return items
}
