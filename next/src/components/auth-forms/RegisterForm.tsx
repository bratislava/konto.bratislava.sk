import { Button, Typography } from '@bratislava/component-library'
import { AccountType } from '@konto-shared/utils/identity-verification'
import { useTranslation } from 'next-i18next/pages'
import { useState } from 'react'
import { Controller } from 'react-hook-form'
import Turnstile from 'react-turnstile'
import { useCounter, useTimeout } from 'usehooks-ts'

import PasswordField from '@/src/components/fields/PasswordField'
import Radio from '@/src/components/fields/Radio'
import RadioGroup from '@/src/components/fields/RadioGroup'
import TextField from '@/src/components/fields/TextField'
import Markdown from '@/src/components/formatting/Markdown'
import AccountErrorAlert from '@/src/components/segments/AccountErrorAlert/AccountErrorAlert'
import { environment } from '@/src/environment'
import { UserAttributes } from '@/src/frontend/dtos/accountDto'
import { useAmplifyClientOAuthContext } from '@/src/frontend/hooks/useAmplifyClientOAuthContext'
import useHookForm from '@/src/frontend/hooks/useHookForm'
import { isBrowser } from '@/src/frontend/utils/general'
import logger from '@/src/frontend/utils/logger'

interface Data {
  email: string
  name?: string
  given_name?: string
  family_name?: string
  password: string
  turnstileToken: string
  account_type: AccountType
}

interface Props {
  onSubmit: (
    email: string,
    password: string,
    turnstileToken: string,
    userAttributes: UserAttributes,
  ) => Promise<any>
  error?: Error | null
  lastEmail?: string
  // used to disabled registration as a legal entity in production (for now)
  disablePO?: boolean
}

// must use `minLength: 1` to implement required field
const schema = {
  type: 'object',
  properties: {
    account_type: {
      type: 'string',
      enum: Object.values(AccountType),
    },
    email: {
      type: 'string',
      minLength: 1,
      format: 'email',
      errorMessage: {
        minLength: 'auth.fields.email.required',
        format: 'auth.fields.email.format',
      },
    },
    password: {
      type: 'string',
      minLength: 1,
      format: 'password',
      errorMessage: {
        minLength: 'auth.fields.password.required',
        format: 'auth.fields.password.format',
      },
    },
    turnstileToken: {
      type: 'string',
      minLength: 1,
    },
  },
  allOf: [
    {
      if: {
        properties: {
          account_type: {
            const: 'fo',
          },
        },
      },
      then: {
        properties: {
          given_name: {
            type: 'string',
            minLength: 1,
            errorMessage: { minLength: 'auth.fields.givenName.required' },
          },
          family_name: {
            type: 'string',
            minLength: 1,
            errorMessage: { minLength: 'auth.fields.familyName.required' },
          },
        },
        required: ['given_name', 'family_name'],
      },
      else: {
        properties: {
          name: {
            type: 'string',
            minLength: 1,
            errorMessage: { minLength: 'auth.fields.businessName.required' },
          },
        },
        required: ['name'],
      },
    },
  ],
  required: ['account_type', 'email', 'password', 'turnstileToken'],
}

/**
 * Figma: https://www.figma.com/design/0VrrvwWs7n3T8YFzoHe92X/BK--Dizajn--DEV-?node-id=814-60380&p=f
 */

const RegisterForm = ({ onSubmit, error, lastEmail, disablePO }: Props) => {
  const { t, i18n } = useTranslation()

  const { clientInfo } = useAmplifyClientOAuthContext()

  const { count: captchaKey, increment: incrementCaptchaKey } = useCounter(0)
  const {
    handleSubmit,
    control,
    errors,
    watch,
    formState: { isSubmitting },
  } = useHookForm<Data>({
    schema,
    defaultValues: {
      account_type: AccountType.PHYSICAL_ENTITY,
      email: '',
      family_name: '',
      given_name: '',
      name: '',
      password: '',
    },
  })
  const [captchaWarning, setCaptchaWarning] = useState<'loading' | 'show' | 'hide'>('loading')

  useTimeout(() => {
    if (!isBrowser() || captchaWarning === 'hide') {
      return
    }
    setCaptchaWarning('show')
  }, 3000)

  const type = watch('account_type')

  const emailHelptextTranslationMap = {
    fo: t('auth.fields.email.helptext.fo'),
    'fo-p': t('auth.fields.email.helptext.fop'),
    po: t('auth.fields.email.helptext.po'),
  } satisfies Record<AccountType, string>

  return (
    <form
      noValidate // We use AJV validation
      className="flex flex-col gap-4 lg:gap-6"
      data-cy="register-form"
      onSubmit={handleSubmit((data: Data) => {
        const userAttributes: UserAttributes = {
          email: data.email,
          given_name: data.given_name,
          family_name: data.family_name,
          name: data.name,
          'custom:account_type': data.account_type,
          // Add client id and name only for registrations that happened through oauth
          ...(clientInfo && {
            'custom:origin_client_id': clientInfo.clientId,
            'custom:origin_client_name': clientInfo.clientName,
          }),
        }
        // force rerender on submit - captcha is valid only for single submit
        incrementCaptchaKey()

        // marketing confirmation always set to true (with new gdpr document we get consent with the registration itself)
        return onSubmit(data.email, data.password, data.turnstileToken, userAttributes)
      })}
    >
      <Typography variant="h2" as="h1" data-cy="register-form-title">
        {t('RegisterForm.title')}
      </Typography>
      <AccountErrorAlert error={error} args={{ email: lastEmail || '' }} />

      {disablePO ? null : (
        <Controller
          name="account_type"
          control={control}
          render={({ field }) => (
            <RadioGroup
              isRequired
              onChange={field.onChange}
              value={field.value}
              label={t('auth.fields.accountType.label')}
              orientation="vertical"
            >
              <Radio value="fo" variant="boxed" data-cy="radio-fyzická-osoba">
                {t('auth.fields.accountType.options.fo')}
              </Radio>
              <Radio value="fo-p" variant="boxed" data-cy="radio-fyzická-osoba---podnikateľ">
                {t('auth.fields.accountType.options.fop')}
              </Radio>
              <Radio value="po" variant="boxed" data-cy="radio-právnická-osoba">
                {t('auth.fields.accountType.options.po')}
              </Radio>
            </RadioGroup>
          )}
        />
      )}
      <Controller
        name="email"
        control={control}
        render={({ field }) => (
          <TextField
            isRequired
            helptext={emailHelptextTranslationMap[type]}
            label={t('auth.fields.email.label')}
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck="false"
            {...field}
            errorMessage={errors.email}
          />
        )}
      />
      {type === AccountType.PHYSICAL_ENTITY && (
        <>
          <Controller
            name="given_name"
            control={control}
            render={({ field }) => (
              <TextField
                isRequired
                label={t('auth.fields.givenName.label')}
                helptext={t('auth.fields.givenName.helptext')}
                autoComplete="given-name"
                autoCapitalize="on"
                autoCorrect="off"
                spellCheck="false"
                {...field}
                errorMessage={errors.given_name}
              />
            )}
          />
          <Controller
            name="family_name"
            control={control}
            render={({ field }) => (
              <TextField
                isRequired
                label={t('auth.fields.familyName.label')}
                helptext={t('auth.fields.familyName.helptext')}
                autoComplete="family-name"
                autoCapitalize="on"
                autoCorrect="off"
                spellCheck="false"
                {...field}
                errorMessage={errors.family_name}
              />
            )}
          />
        </>
      )}
      {(type === AccountType.LEGAL_ENTITY || type === AccountType.SELF_EMPLOYED_ENTITY) && (
        <Controller
          name="name"
          control={control}
          render={({ field }) => (
            <TextField
              isRequired
              label={t('auth.fields.businessName.label')}
              autoCapitalize="on"
              autoCorrect="off"
              spellCheck="false"
              {...field}
              errorMessage={errors.name}
            />
          )}
        />
      )}
      <Controller
        name="password"
        control={control}
        render={({ field }) => (
          <PasswordField
            isRequired
            label={t('auth.fields.password.label')}
            helptext={t('auth.fields.password.helptext')}
            autoComplete="new-password"
            {...field}
            errorMessage={errors.password}
          />
        )}
      />
      <Markdown
        variant="small"
        content={t('RegisterForm.marketingConfirmation')}
        className="text-center"
      />
      <Controller
        name="turnstileToken"
        control={control}
        render={({ field: { onChange } }) => (
          <>
            <Turnstile
              theme="light"
              language={i18n.language}
              key={captchaKey}
              sitekey={environment.cloudflareTurnstileSiteKey}
              className="self-center"
              onVerify={(token) => {
                setCaptchaWarning('hide')
                onChange(token)
              }}
              onError={(error) => {
                logger.error('Turnstile error:', error)
                setCaptchaWarning('show')

                return onChange(null)
              }}
              onTimeout={() => {
                logger.error('Turnstile timeout')
                setCaptchaWarning('show')
                onChange(null)
              }}
              onExpire={() => {
                logger.warn('Turnstile expire - should refresh automatically')
                onChange(null)
              }}
            />

            {captchaWarning === 'show' && (
              <Typography variant="p-small" className="italic">
                {t('auth.captchaWarning')}
              </Typography>
            )}
          </>
        )}
      />
      <Button variant="solid" type="submit" fullWidth isDisabled={isSubmitting}>
        {t('RegisterForm.submit')}
      </Button>
    </form>
  )
}

export default RegisterForm
