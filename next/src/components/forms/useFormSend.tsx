import { SendAllowedForUserResult } from '@konto-shared/forms/send-policy/sendPolicy'
import { AccountType } from '@konto-shared/utils/identity-verification'
import { useMutation } from '@tanstack/react-query'
import { AxiosResponse, isAxiosError } from 'axios'
import { useRouter } from 'next/router'
import { useTranslation } from 'next-i18next/pages'
import { SendFormResponseDto } from 'openapi-clients/forms'
import React, {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useRef,
} from 'react'

import { formsClient } from '@/src/clients/forms'
import { useFormSignature } from '@/src/components/forms/signer/useFormSignature'
import {
  getSignatureRejectionReasonFromError,
  useSignatureRejectionMessage,
} from '@/src/components/forms/signer/useSignatureRejectionMessage'
import { useFormSummary } from '@/src/components/forms/steps/Summary/useFormSummary'
import { useFormContext } from '@/src/components/forms/useFormContext'
import { useFormData } from '@/src/components/forms/useFormData'
import { useFormLeaveProtection } from '@/src/components/forms/useFormLeaveProtection'
import { useFormSent } from '@/src/components/forms/useFormSent'
import { useFormModals } from '@/src/components/modals/FormModals/useFormModals'
import { RegistrationModalType } from '@/src/components/modals/RegistrationModal'
import useToast from '@/src/components/simple-components/Toast/useToast'
import { environment } from '@/src/environment'
import { useSsrAuth } from '@/src/frontend/hooks/useSsrAuth'
import { isFormSubmitDisabled } from '@/src/frontend/utils/formSummary'
import {
  NASES_TOKEN_QUERY_KEY,
  popSendEidMetadata,
  setSendEidMetadata,
} from '@/src/frontend/utils/metadataStorage'

/**
 * This hook controls the sending of the form. The logic is scattered across the app.
 *
 * Form send:
 * 1. The user clicks on the "Odoslať" button.
 * 2. All the conditions in `handleSendButtonPress` are checked. If any of it fails an appropriate modal is shown.
 * 3. Confirmation modal is shown.
 * 4. `sendFormMutate` is called. On success, we redirect to the success page. On error, we show an error.
 *
 *
 * Form eID send:
 * 1. The user clicks on the "Odoslať s eID" button.
 * 2. All the conditions in `handleSendEidButtonPress` are checked. If any of it fails an appropriate modal is shown.
 * 3. Confirmation modal is shown.
 * 4. `saveConceptAndSendEidMutate` is called. This doesn't send the form! This triggers the concept save and redirects to the eID login page.
 *    The concept must be saved so if user comes back or successfully logs in, the form has the correct data. Before redirecting, we store the
 *    metadata (form id and form slug) in the sessionStorage to be able to restore it after the user comes back.
 *
 *    If the user comes back without login, we immediately pop the metadata from the sessionStorage not to be used inappropriately in the future.
 *  5. If user successfully logs in, he/she is redirected to /nases/login with the token in the URL. As it is not possible to parametrize the
 *   redirect URL, the login page retrieves the metadata from the sessionStorage and redirects back to the form URL. The URL contains the token,
 *   which, if it's detected is immediately removed from the URL and the form is sent using `sendFormEidMutate`.
 */

const useGetContext = () => {
  const { t } = useTranslation()
  const router = useRouter()

  const { showToast } = useToast()
  // As the token is immediately removed from the URL, we need to store it in a ref.
  const sendEidTokenRef = useRef<string | null>(null)
  const {
    formId,
    formDefinition: { slug },
    evaluatedSendPolicy: { sendPossible, sendAllowedForUserResult, eidSendPossible },
  } = useFormContext()
  const { formData } = useFormData()
  const { getValidatedSummary, getUploadFiles, getScanFiles } = useFormSummary()
  const { isSignedIn, accountType } = useSsrAuth()
  const { turnOffLeaveProtection } = useFormLeaveProtection()
  const { isValidSignature, signature, setSignatureRejected } = useFormSignature()
  const getSignatureRejectionMessage = useSignatureRejectionMessage()

  const {
    setRegistrationModal,
    setSendIdentityMissingModal,
    setSendFilesScanningModal,
    setSendFilesUploadingModal,
    setSendConfirmationModal,
    setSendConfirmationEidModal,
    setSendConfirmationEidLegalModal,
    setSendConfirmationNonAuthenticatedEidModal,
    setEidSendingModal,
    setEidSendErrorModal,
  } = useFormModals()
  const { setFormIsSent } = useFormSent()

  const { mutate: sendFormMutate, isPending: sendFormIsPending } = useMutation({
    mutationFn: () =>
      formsClient.formSenderControllerSendAndUpdateForm(
        formId,
        {
          formDataJson: formData,
        },
        { authStrategy: 'authOrGuestWithToken' },
      ),
    networkMode: 'always',
    onSuccess: () => {
      setFormIsSent()
    },
    onError: (error) => {
      // A special case when user submits the form, but doesn't receive the response and then tries to send the form again.
      // TODO: Use error code instead of error name from API when fixed & type
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      if (isAxiosError(error) && error.response?.data?.errorName === 'FORM_NOT_EDITABLE_ERROR') {
        setFormIsSent()

        return
      }

      showToast({ message: t('useFormSend.error'), variant: 'error' })
    },
  })

  const { mutate: saveConceptAndSendEidMutate, isPending: saveConceptAndSendEidIsPending } =
    useMutation({
      mutationFn: () =>
        formsClient.formsControllerUpdateForm(
          formId,
          {
            formDataJson: formData,
            // `null` must be set explicitly, otherwise the signature would not be removed if needed
            formSignature: signature ?? null,
          },
          { authStrategy: 'authOrGuestWithToken' },
        ),
      networkMode: 'always',
      onSuccess: () => {
        setSendEidMetadata({ formSlug: slug, formId })
        turnOffLeaveProtection()
        // We are redirecting to a trusted URL
        window.location.href = environment.slovenskoSkLoginUrl

        // a promise returned is awaited before toggling the isLoading
        // we use this to forbid the user to close the modal / edit the data / send the form again while redirecting
        return new Promise(() => {})
      },
      onError: () => {
        showToast({ message: t('useFormSend.error'), variant: 'error' })
      },
    })

  const { mutate: sendFormEidMutate, isPending: sendFormEidIsPending } = useMutation<
    AxiosResponse<SendFormResponseDto>,
    unknown,
    { fromRepeatModal?: boolean }
  >({
    mutationFn: () =>
      formsClient.formSenderControllerSendAndUpdateFormEid(
        formId,
        {
          formDataJson: formData,
          // `null` must be set explicitly, otherwise the signature would not be removed if needed
          formSignature: signature ?? null,
          eidToken: sendEidTokenRef.current as string,
        },
        { authStrategy: 'authOrGuestWithToken' },
      ),
    networkMode: 'always',
    onSuccess: () => {
      setFormIsSent()
    },
    onError: (error, { fromRepeatModal }) => {
      // A special case when user submits the form, but doesn't receive the response and then tries to send the form again.
      // TODO: Use error code instead of error name from API when fixed & type
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      if (isAxiosError(error) && error.response?.data?.errorName === 'FORM_NOT_EDITABLE_ERROR') {
        setFormIsSent()

        return
      }

      setEidSendingModal(false)

      // Sending again would fail the same way, the user has to sign again (the summary shows why).
      const signatureRejectionReason = getSignatureRejectionReasonFromError(error)
      if (signatureRejectionReason) {
        setSignatureRejected(signatureRejectionReason)
        showToast({
          message: getSignatureRejectionMessage(signatureRejectionReason),
          variant: 'error',
        })

        return
      }

      setEidSendErrorModal({
        isOpen: true,
        confirmCallback: () => {
          if (!sendFormEidIsPending) {
            sendFormEidMutate({ fromRepeatModal: true })
          }
        },
      })
      if (fromRepeatModal) {
        showToast({ message: t('useFormSend.error'), variant: 'error' })
      }
    },
  })

  /**
   * As we don't want users to trigger the send again by reload we immediately remove the token from the URL.
   */
  const removeSendIdTokenFromUrl = () => {
    const url = new URL(window.location.href)
    const params = new URLSearchParams(url.search)
    params.delete(NASES_TOKEN_QUERY_KEY)
    url.search = params.toString()
    // eslint-disable-next-line @typescript-eslint/no-floating-promises
    router.replace(url.toString(), undefined, { shallow: true })
  }

  // https://stackoverflow.com/a/74609594
  const effectOnceRan = useRef(false)
  useEffect(() => {
    if (effectOnceRan.current) {
      return
    }
    effectOnceRan.current = true
    popSendEidMetadata()

    // If there is a send token in the URL, send the form via eID.
    if (router.query[NASES_TOKEN_QUERY_KEY] && !sendFormEidIsPending) {
      sendEidTokenRef.current = router.query[NASES_TOKEN_QUERY_KEY] as string

      removeSendIdTokenFromUrl()

      setEidSendingModal(true)
      sendFormEidMutate({})
    }
    // Rewritten from useEffectOnce
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const submitDisabled = useCallback(
    () => isFormSubmitDisabled(getValidatedSummary(), isValidSignature()),
    [getValidatedSummary, isValidSignature],
  )

  const handleSendButtonPress = () => {
    if (submitDisabled() || sendFormIsPending || !sendPossible) {
      return
    }

    if (
      sendAllowedForUserResult === SendAllowedForUserResult.AuthenticationMissing ||
      sendAllowedForUserResult === SendAllowedForUserResult.AuthenticationAndVerificationMissing
    ) {
      setRegistrationModal(RegistrationModalType.NotAuthenticatedSubmitForm)

      return
    }

    if (sendAllowedForUserResult === SendAllowedForUserResult.VerificationMissing) {
      setSendIdentityMissingModal(true)

      return
    }

    if (sendAllowedForUserResult !== SendAllowedForUserResult.Allowed) {
      throw new Error(`Unhandled case: ${sendAllowedForUserResult}`)
    }

    if (getUploadFiles().length > 0) {
      setSendFilesUploadingModal(true)

      return
    }

    if (getScanFiles().length > 0) {
      setSendFilesScanningModal(true)

      return
    }

    setSendConfirmationModal({
      isOpen: true,
      confirmCallback: () => sendFormMutate(),
    })
  }

  const handleSendEidButtonPress = () => {
    if (submitDisabled() || sendFormEidIsPending || !eidSendPossible) {
      return
    }

    if (getUploadFiles().length > 0) {
      setSendFilesUploadingModal(true)

      return
    }

    if (getScanFiles().length > 0) {
      setSendFilesScanningModal(true)

      return
    }

    const modalValue = {
      isOpen: true,
      confirmCallback: async () => {
        saveConceptAndSendEidMutate()
      },
    }

    if (!isSignedIn) {
      setSendConfirmationNonAuthenticatedEidModal(modalValue)

      return
    }

    if (accountType === AccountType.PHYSICAL_ENTITY) {
      setSendConfirmationEidModal(modalValue)

      return
    }

    if (
      accountType === AccountType.LEGAL_ENTITY ||
      accountType === AccountType.SELF_EMPLOYED_ENTITY
    ) {
      setSendConfirmationEidLegalModal(modalValue)
    }
  }

  return {
    sendPossible,
    handleSendButtonPress,
    sendFormIsPending,
    saveConceptAndSendEidIsPending,
    sendFormEidIsPending,
    eidSendPossible,
    handleSendEidButtonPress,
    submitDisabled,
  }
}

const FormSendContext = createContext<ReturnType<typeof useGetContext> | undefined>(undefined)

export const FormSendProvider = ({ children }: PropsWithChildren) => {
  const context = useGetContext()

  return <FormSendContext.Provider value={context}>{children}</FormSendContext.Provider>
}

export const useFormSend = () => {
  const context = useContext(FormSendContext)
  if (!context) {
    throw new Error('useFormSend must be used within a FormSendProvider')
  }

  return context
}
