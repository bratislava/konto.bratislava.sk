import { updateUserAttributes } from 'aws-amplify/auth'
import { useTranslation } from 'next-i18next/pages'
import React, { useState } from 'react'

import PhoneNumberForm, { PhoneNumberData } from '@/src/components/auth-forms/PhoneNumberForm'
import MessageModal from '@/src/components/widget-components/Modals/MessageModal'
import { useSsrAuth } from '@/src/frontend/hooks/useSsrAuth'
import { GENERIC_ERROR_MESSAGE, isError } from '@/src/frontend/utils/errors'
import logger from '@/src/frontend/utils/logger'

// const getInitialOpen = (userAttributes: UserAttributes | null) => {
//   // Signed out
//   if (!userAttributes) {
//     return false
//   }
//
//   return userAttributes.phone_number == null && userAttributes['custom:hide_phone_modal'] !== 'true'
// }

// TODO: Phone number modal is temporarily hidden. Remove completely if not use in long-term.
const PhoneNumberModal = () => {
  const { t } = useTranslation()

  const { userAttributes } = useSsrAuth()
  const [isOpen, setIsOpen] = useState(false) // useState(getInitialOpen(userAttributes))
  const [phoneNumberError, setPhoneNumberError] = useState<Error | null>(null)

  const handleOpenChange = async (open: boolean) => {
    setIsOpen(open)

    if (!open) {
      try {
        await updateUserAttributes({ userAttributes: { 'custom:hide_phone_modal': 'true' } })
      } catch (error) {
        // We want to fail silently here, as this is not a critical operation
        logger.error(
          { err: error },
          `${GENERIC_ERROR_MESSAGE} - unexpected object thrown in handleOpenChange:`,
        )
      }
    }
  }

  const onSubmitPhoneNumber = async (submitData: { data?: PhoneNumberData }) => {
    try {
      const {
        phone_number: { isUpdated },
      } = await updateUserAttributes({
        userAttributes: { phone_number: submitData.data?.phone_number },
      })
      if (isUpdated) {
        setIsOpen(false)
      } else {
        throw new Error('Unknown error')
      }
    } catch (error) {
      if (isError(error)) {
        setPhoneNumberError(error)
      } else {
        logger.error(
          { err: error },
          `${GENERIC_ERROR_MESSAGE} - unexpected object thrown in onSubmitPhoneNumber:`,
        )
        setPhoneNumberError(new Error('Unknown error'))
      }
    }
  }

  const resetError = () => {
    setPhoneNumberError(null)
  }

  return (
    <MessageModal
      title={t('PhoneNumberModal.title')}
      type="info"
      isOpen={isOpen}
      onOpenChange={handleOpenChange}
      mobileFullScreen
      dataCy="add-phone-number"
      // TODO: Move button from inside the form here.
    >
      <PhoneNumberForm
        defaultValues={{ phone_number: userAttributes?.phone_number ?? '' }}
        onSubmit={onSubmitPhoneNumber}
        error={phoneNumberError}
        onHideError={resetError}
      />
    </MessageModal>
  )
}

export default PhoneNumberModal
