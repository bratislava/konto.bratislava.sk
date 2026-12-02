import { Typography } from '@bratislava/component-library'
import { focusWithoutScrolling, isTabbable } from '@react-aria/utils'
import { ErrorListProps } from '@rjsf/utils'
import { BAJSONSchema7 } from 'forms-shared/form-utils/ajvKeywords'
import { getSummaryJson } from 'forms-shared/summary-json/getSummaryJson'
import { getSummaryJsonErrorItems } from 'forms-shared/summary-json/getSummaryJsonErrorItems'
import { SummaryJsonType } from 'forms-shared/summary-json/summaryJsonTypes'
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

/**
 * Error summary displayed at the top of the form after a failed submit, modelled on the GOV.UK error summary:
 * https://design-system.service.gov.uk/components/error-summary/
 *
 * Each item names the field with the titles of the array items it is in, e.g. "Stavba č. 1 › Meno: Vyplňte pole.", and
 * links to it. The items come from `getSummaryJsonErrorItems` with the summary JSON of the step, which holds what the
 * form displays for the current data, with the labels it displays, so the items are in the order of the form and the
 * errors of fields that are not displayed anymore (e.g. of a branch of a conditional field that doesn't apply after a
 * change) are left out.
 */
const BAErrorListTemplate = ({ errors, errorSchema, schema }: ErrorListProps) => {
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

  const items = getSummaryJsonErrorItems(summaryJson.steps, { errors, errorSchema })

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
            {items.map(({ node, arrayItemTitles, error }) => {
              const label = node.type === SummaryJsonType.Field ? node.label : node.title
              const name = [...arrayItemTitles, label].join(' › ')

              return (
                <li key={node.id}>
                  <a
                    href={`#${node.id}`}
                    onClick={(event) => handleLinkClick(event, node.id)}
                    className="text-size-p-small-r font-medium underline underline-offset-4 lg:text-size-p-small"
                  >
                    {`${name}: ${getMessage(error, { withFieldLabel: false })}`}
                  </a>
                </li>
              )
            })}
          </ul>
        </div>
      </div>
    </div>
  )
}

export default BAErrorListTemplate
