import { defaultUiSchema, getBaFormDefaults } from 'forms-shared/form-utils/formDefaults'
import { useMemo, useRef } from 'react'
import { useIsomorphicLayoutEffect } from 'usehooks-ts'

import FormControls from '@/src/components/forms/FormControls'
import FormUploadXmlJson from '@/src/components/forms/FormUploadXmlJson'
import StepperView from '@/src/components/forms/steps/StepperView'
import FormSummary from '@/src/components/forms/steps/Summary/FormSummary'
import ThemedForm from '@/src/components/forms/ThemedForm'
import { useFormContext } from '@/src/components/forms/useFormContext'
import { useFormData } from '@/src/components/forms/useFormData'
import { useFormErrorTranslations } from '@/src/components/forms/useFormErrorTranslations'
import { useFormState } from '@/src/components/forms/useFormState'
import { useFormValidatorRegistry } from '@/src/components/forms/useFormValidatorRegistry'
import SectionContainer from '@/src/components/layouts/SectionContainer'
import FormModals from '@/src/components/modals/FormModals/FormModals'
import TemporarilyDisabledAlert from '@/src/components/segments/TemporarilyDisabledAlert/TemporarilyDisabledAlert'
import FormBottomMenu from '@/src/components/simple-components/FormBottomMenu'
import FormHeader from '@/src/components/simple-components/FormHeader'
import {
  ErrorSummaryContext,
  focusErrorSummary,
} from '@/src/components/widget-wrappers/BAErrorListTemplate'

const FormStep = () => {
  const {
    isReadonly,
    formDefinition: { schema },
  } = useFormContext()
  const { formData } = useFormData()
  const { currentStepperStep, currentStepSchema, handleFormOnSubmit, handleFormOnChange } =
    useFormState()
  const validatorRegistry = useFormValidatorRegistry()
  const { transformErrors } = useFormErrorTranslations()
  const errorSummaryRef = useRef<HTMLDivElement>(null)
  const errorSummaryContext = useMemo(
    () => ({ summaryRef: errorSummaryRef, formSchema: schema }),
    [schema],
  )

  return (
    <ErrorSummaryContext.Provider value={errorSummaryContext}>
      <ThemedForm
        key={`form-step-${currentStepperStep.index}`}
        schema={currentStepSchema!}
        uiSchema={defaultUiSchema}
        formData={formData}
        readonly={isReadonly}
        onSubmit={(e) => {
          handleFormOnSubmit(e.formData)
        }}
        onChange={(e) => {
          handleFormOnChange(e.formData)
        }}
        transformErrors={transformErrors}
        showErrorList="top"
        focusOnFirstError={() => focusErrorSummary(errorSummaryRef.current)}
        omitExtraData
        liveOmit
        noHtml5Validate
        {...getBaFormDefaults(currentStepSchema!, validatorRegistry)}
      >
        {/* returning null would make RJSF render the default submit button */}
        {/* eslint-disable-next-line react/jsx-no-useless-fragment */}
        {isReadonly ? <></> : <FormControls />}
      </ThemedForm>
    </ErrorSummaryContext.Provider>
  )
}

const FormContent = () => {
  const { displayHeaderAndMenu, strapiForm } = useFormContext()
  const { currentStepIndex, currentStepperStep, popScrollToFieldId } = useFormState()

  useIsomorphicLayoutEffect(() => {
    const fieldId = popScrollToFieldId()
    const element = fieldId ? document.querySelector(`#${fieldId}`) : null

    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'start' })
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
    // We don't want popScrollToFieldId to trigger the effect
  }, [currentStepIndex])

  return (
    <>
      <FormModals />
      <FormUploadXmlJson />
      {displayHeaderAndMenu && <FormHeader />}
      <SectionContainer>
        <div
          className="flex flex-col gap-10 pt-0 pb-6 lg:flex-row lg:gap-20 lg:py-10"
          data-cy="form-container"
        >
          {/*
            Keeps the form in place when content above the viewport changes height, e.g. when errors leave the error
            summary or conditional fields are hidden. Browsers compensate such changes by scroll anchoring: they keep
            one visible element (the anchor) in place, picking the first one in DOM order
            (https://drafts.csswg.org/css-scroll-anchoring/). On desktop, the stepper column is next to the form and
            comes before it in the DOM, so it becomes the anchor whenever it is on screen, which is always, as the
            column spans the whole height of the form. Changes in the form don't move it, so nothing is compensated and
            the form jumps. Excluded from the anchor selection, the anchor is picked in the form and the browser keeps
            it in place. Moving the stepper after the form in the DOM would do the same, but would break the reading and
            focus order. On mobile, the stepper is above the form and scrolls away.
          */}
          <StepperView className="lg:[overflow-anchor:none]" />
          <div className="grow">
            {/* On the summary step the alert is rendered by SummaryHeader. */}
            {currentStepperStep.index !== 'summary' ? (
              <TemporarilyDisabledAlert
                strapiForm={strapiForm}
                variant="form"
                className="mb-6 lg:mb-8"
              />
            ) : null}
            {currentStepperStep.index === 'summary' ? <FormSummary /> : <FormStep />}
            {displayHeaderAndMenu && <FormBottomMenu />}
          </div>
        </div>
      </SectionContainer>
    </>
  )
}

export default FormContent
