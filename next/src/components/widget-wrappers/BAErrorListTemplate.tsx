import { Typography } from '@bratislava/component-library'
import { focusWithoutScrolling, isTabbable } from '@react-aria/utils'
import {
  ErrorListProps,
  ERRORS_KEY,
  getByPath,
  RJSFValidationError,
  toFieldPathId,
  toPath,
} from '@rjsf/utils'
import { BAJSONSchema7 } from 'forms-shared/form-utils/ajvKeywords'
import { getSummaryJson } from 'forms-shared/summary-json/getSummaryJson'
import {
  SummaryJsonFieldOrArray,
  SummaryJsonForm,
  SummaryJsonType,
} from 'forms-shared/summary-json/summaryJsonTypes'
import { useTranslation } from 'next-i18next/pages'
import { createContext, MouseEvent, RefObject, useContext, useDeferredValue, useMemo } from 'react'

import { useFormData } from '@/src/components/forms/useFormData'
import { useFormErrorTranslations } from '@/src/components/forms/useFormErrorTranslations'
import { useFormValidatorRegistry } from '@/src/components/forms/useFormValidatorRegistry'
import Icon from '@/src/components/icon-components/Icon'

type ErrorSummaryContextType = {
  /** The element of the error summary, the form focuses it after a failed submit. */
  summaryRef: RefObject<HTMLDivElement | null>
  /** Schema of the whole form, for its title: the summary JSON requires it, but the schema of a step doesn't have it. */
  formSchema: BAJSONSchema7
}

export const ErrorSummaryContext = createContext<ErrorSummaryContextType | null>(null)

/**
 * To be called from RJSF `focusOnFirstError`, which runs after the state of a failed submit is committed, so the summary
 * is already rendered. As in the GOV.UK error summary, the focus moves to the summary rather than to the first field:
 * the user learns about all the problems at once and screen readers read the list.
 */
export const focusErrorSummary = (summary: HTMLElement | null) => {
  summary?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  summary?.focus({ preventScroll: true })
}

/**
 * The invalid control of the field, otherwise its first control. The field can contain other tabbable elements before
 * the control, e.g. links in its help text.
 */
const getFocusTarget = (fieldElement: HTMLElement) => {
  const tabbableElements = Array.from(fieldElement.querySelectorAll<HTMLElement>('*')).filter(
    isTabbable,
  )

  return (
    tabbableElements.find((element) => element.closest('[aria-invalid="true"]')) ??
    tabbableElements.at(0)
  )
}

const handleLinkClick = (event: MouseEvent<HTMLAnchorElement>, fieldId: string) => {
  const fieldElement = document.getElementById(fieldId)
  if (!fieldElement) {
    return
  }

  event.preventDefault()
  const focusTarget = getFocusTarget(fieldElement)
  // Focused first, as some controls scroll themselves into view on focus (e.g. date segments), the scroll after it wins.
  if (focusTarget) {
    focusWithoutScrolling(focusTarget)
  }
  // As in the GOV.UK error summary: scrolling to the focused control could hide its label, the wrapper starts with it.
  fieldElement.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

type ErrorSummaryItem = {
  /** Id of the field, the same in the form and in the summary JSON. */
  id: string
  /** Label of the field with the titles of the array items it is in, e.g. "Stavba č. 1 › Meno". */
  name: string
  error: RJSFValidationError
}

/**
 * Goes through the fields and arrays of the summary JSON, in the order of the form, and lists those with an error.
 */
const getErrorSummaryItems = (
  summaryJson: SummaryJsonForm,
  errorsById: Map<string, RJSFValidationError>,
) => {
  const items: ErrorSummaryItem[] = []

  const visit = (nodes: SummaryJsonFieldOrArray[], breadcrumbs: string[]) => {
    nodes.forEach((node) => {
      const error = errorsById.get(node.id)
      if (error) {
        const label = node.type === SummaryJsonType.Field ? node.label : node.title
        items.push({ id: node.id, name: [...breadcrumbs, label].join(' › '), error })
      }

      if (node.type === SummaryJsonType.Array) {
        node.items.forEach((item) => visit(item.children, [...breadcrumbs, item.title]))
      }
    })
  }
  summaryJson.steps.forEach((step) => visit(step.children, []))

  return items
}

/**
 * Error summary displayed at the top of the form after a failed submit, modelled on the GOV.UK error summary:
 * https://design-system.service.gov.uk/components/error-summary/
 *
 * Each item names the field with the titles of the array items it is in, e.g. "Stavba č. 1 › Meno: Vyplňte pole.", and
 * links to it. The fields come from the summary JSON of the step, which holds what the form displays for the current
 * data, with the labels it displays, so the items are in the order of the form and the errors of fields that are not
 * displayed anymore (e.g. of a branch of a conditional field that doesn't apply after a change) are left out.
 */
const BAErrorListTemplate = ({ errors, errorSchema, schema, registry }: ErrorListProps) => {
  const { t } = useTranslation()
  const { getMessage } = useFormErrorTranslations()
  const { formData } = useFormData()
  const validatorRegistry = useFormValidatorRegistry()
  const context = useContext(ErrorSummaryContext)
  if (!context) {
    throw new Error('BAErrorListTemplate must be used within ErrorSummaryContext')
  }
  const { summaryRef, formSchema } = context

  // The summary is displayed until the next submit, so it is updated as the user types. Getting the summary JSON takes a
  // few milliseconds for larger steps, therefore it is deferred: React renders the typed value first and skips the
  // summary of values typed in the meantime.
  const deferredSchema = useDeferredValue(schema)
  const deferredFormData = useDeferredValue(formData)
  const summaryJson = useMemo(
    () =>
      getSummaryJson({
        schema: { ...deferredSchema, title: formSchema.title },
        formData: deferredFormData,
        validatorRegistry,
      }),
    [deferredSchema, deferredFormData, formSchema.title, validatorRegistry],
  )

  const errorsById = new Map<string, RJSFValidationError>()
  errors.forEach((error) => {
    const path = toPath(error.property ?? '')
    // RJSF keeps the list of errors until the next submit, but as soon as a field changes, it removes the field's errors
    // from `errorSchema`, which hides its inline error. The summary follows the inline errors.
    const fieldErrors = getByPath<string[] | undefined>(errorSchema, [...path, ERRORS_KEY])
    const { $id } = toFieldPathId('', registry.globalFormOptions, path)
    // A field can have more errors (all of them are displayed inline), the summary lists each field once.
    if (fieldErrors?.length && !errorsById.has($id)) {
      errorsById.set($id, error)
    }
  })
  const items = getErrorSummaryItems(summaryJson, errorsById)

  if (items.length === 0) {
    return null
  }

  return (
    // `tabIndex={-1}` makes the summary focusable without adding it to the tab order
    <div
      ref={summaryRef}
      tabIndex={-1}
      className="mb-8 rounded-lg bg-negative-100 p-4 text-negative-700 base-focus-ring focus:ring-3 lg:p-6"
      data-cy="form-error-summary"
    >
      <div role="alert" className="flex gap-3">
        <Icon name="error" className="size-6 shrink-0" />
        <div className="flex flex-col gap-3">
          <Typography variant="h5" as="h2" className="text-gray-800">
            {t('BAErrorListTemplate.title')}
          </Typography>
          <ul className="flex flex-col gap-2">
            {items.map(({ id, name, error }) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  onClick={(event) => handleLinkClick(event, id)}
                  className="text-size-p-small-r font-medium underline underline-offset-4 lg:text-size-p-small"
                >
                  {`${name}: ${getMessage(error, { withFieldLabel: false })}`}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

export default BAErrorListTemplate
