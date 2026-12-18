import { Button, Typography } from '@bratislava/component-library'
import { useTranslation } from 'next-i18next/pages'
import { useEffect, useState } from 'react'
import { Controller } from 'react-hook-form'

import TextField from '@/src/components/fields/TextField'
import Markdown from '@/src/components/formatting/Markdown'
import AccountErrorAlert from '@/src/components/segments/AccountErrorAlert/AccountErrorAlert'
import useHookForm from '@/src/frontend/hooks/useHookForm'
import logger from '@/src/frontend/utils/logger'

interface Data {
  verificationCode: string
}

interface Props {
  onSubmit: (verificationCode: string) => Promise<any>
  onResend: () => Promise<any>
  error?: Error | null
  lastEmail: string
}

// must use `minLength: 1` to implement required field
const schema = {
  type: 'object',
  properties: {
    verificationCode: {
      type: 'string',
      minLength: 1,
      format: 'verificationCode',
      errorMessage: {
        minLength: 'auth.fields.verificationCode.required',
        format: 'auth.fields.verificationCode.format',
      },
    },
  },
  required: ['verificationCode'],
}

/**
 * Figma: https://www.figma.com/design/0VrrvwWs7n3T8YFzoHe92X/BK--Dizajn--DEV-?node-id=814-60380&p=f&m=dev
 */

const EmailVerificationForm = ({ onSubmit, error, onResend, lastEmail }: Props) => {
  const { t } = useTranslation()

  const [lastVerificationCode, setLastVerificationCode] = useState('')
  const [resendIsLoading, setResendIsLoading] = useState(false)

  const noError: boolean = error === null || error === undefined

  const {
    handleSubmit,
    control,
    errors,
    formState: { isSubmitting },
  } = useHookForm<Data>({
    schema,
    defaultValues: { verificationCode: '' },
  })

  const [count, setCount] = useState(60)

  useEffect(() => {
    if (count > 0) {
      setTimeout(() => setCount((state) => state - 1), 1000)
    }
  }, [count])

  const handleResend = async () => {
    setCount(60)
    setResendIsLoading(true)
    await onResend()
    setResendIsLoading(false)
  }

  return (
    <form
      noValidate // We use AJV validation
      className="flex flex-col gap-4 lg:gap-6"
      data-cy="verification-form"
      onSubmit={handleSubmit((data: Data) => {
        setLastVerificationCode(data.verificationCode)

        return onSubmit(data.verificationCode).catch((error_) =>
          logger.error({ err: error_ }, 'Submit failed'),
        )
      })}
    >
      <Typography variant="h3" as="h1">
        {t('EmailVerificationForm.title')}
      </Typography>
      <Typography variant="p-small" data-cy="verification-description">
        {t('EmailVerificationForm.description', { email: lastEmail || '' })}
      </Typography>
      <AccountErrorAlert
        error={error}
        args={{
          email: lastEmail || '',
          verificationCode: lastVerificationCode,
        }}
      />
      <Controller
        name="verificationCode"
        control={control}
        render={({ field }) => (
          <TextField
            isRequired
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck="false"
            label={t('auth.fields.verificationCode.label')}
            {...field}
            errorMessage={errors.verificationCode}
          />
        )}
      />
      <Button variant="solid" type="submit" fullWidth isDisabled={isSubmitting}>
        {t('EmailVerificationForm.submit')}
      </Button>
      {/* don't show timer if error */}

      <div className="text-size-p-small-r lg:text-size-p-small">
        {noError && count > 0 && (
          <div className="mb-4">
            <span>{t('auth.resendCode.description')}</span>{' '}
            <span>{t('auth.resendCode.countdown', { cnt: count })}</span>
          </div>
        )}
        <Markdown variant="small" content={t('EmailVerificationForm.checkSpamInfo')} />
      </div>

      <Button
        variant="outline"
        onPress={handleResend}
        fullWidth
        isDisabled={count > 0 && noError}
        isLoading={resendIsLoading}
      >
        {t('auth.resendCode.button')}
      </Button>
    </form>
  )
}

export default EmailVerificationForm
