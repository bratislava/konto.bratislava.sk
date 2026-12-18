import { confirmResetPassword, resetPassword } from 'aws-amplify/auth'
import { useRouter } from 'next/router'
import { useTranslation } from 'next-i18next/pages'
import { useRef, useState } from 'react'

import { strapiClient } from '@/src/clients/graphql-strapi'
import ForgottenPasswordForm from '@/src/components/auth-forms/ForgottenPasswordForm'
import NewPasswordForm from '@/src/components/auth-forms/NewPasswordForm'
import AccountContainer from '@/src/components/layouts/AccountContainer'
import PageLayout from '@/src/components/layouts/PageLayout'
import { GeneralContextProvider } from '@/src/components/logic/GeneralContextProvider'
import { SsrAuthProviderHOC } from '@/src/components/logic/SsrAuthContext'
import AccountLink from '@/src/components/segments/AccountLink/AccountLink'
import AccountSuccessAlert from '@/src/components/segments/AccountSuccessAlert/AccountSuccessAlert'
import HorizontalDivider from '@/src/components/simple-components/HorizontalDivider'
import SeoHead from '@/src/components/simple-components/SeoHead'
import { AmplifyClientOAuthProvider } from '@/src/frontend/hooks/useAmplifyClientOAuthContext'
import { useQueryParamRedirect } from '@/src/frontend/hooks/useQueryParamRedirect'
import { amplifyGetServerSideProps } from '@/src/frontend/utils/amplifyServer'
import { GENERIC_ERROR_MESSAGE, isError } from '@/src/frontend/utils/errors'
import { fetchClientInfo } from '@/src/frontend/utils/fetchClientInfo'
import logger from '@/src/frontend/utils/logger'
import { slovakServerSideTranslations } from '@/src/frontend/utils/slovakServerSideTranslations'
import { AuthPageCommonProps } from '@/src/pages/prihlasenie'
import { ROUTES } from '@/src/utils/routes'

enum ForgotPasswordStatus {
  INIT = 'INIT',
  NEW_PASSWORD_REQUIRED = 'NEW_PASSWORD_REQUIRED',
  NEW_PASSWORD_SUCCESS = 'NEW_PASSWORD_SUCCESS',
}

export const getServerSideProps = amplifyGetServerSideProps(
  async ({ context }) => {
    const [general, clientInfo] = await Promise.all([
      strapiClient.General(),
      fetchClientInfo(context.query),
    ])

    return {
      props: {
        general,
        clientInfo,
        ...(await slovakServerSideTranslations()),
      },
    }
  },
  { requiresSignOut: true, redirectQueryParam: true },
)

const ForgottenPasswordPage = ({ general, clientInfo }: AuthPageCommonProps) => {
  const { t } = useTranslation()
  const router = useRouter()

  const [lastEmail, setLastEmail] = useState('')
  const [forgotPasswordError, setForgotPasswordError] = useState<Error | null>(null)
  const [forgotPasswordStatus, setForgotPasswordStatus] = useState<ForgotPasswordStatus>(
    ForgotPasswordStatus.INIT,
  )
  const { getRouteWithRedirect } = useQueryParamRedirect()
  const accountContainerRef = useRef<HTMLDivElement>(null)

  const handleErrorChange = (error: Error | null) => {
    setForgotPasswordError(error)

    if (error) {
      accountContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  const onConfirm = async () => {
    await router
      .push(getRouteWithRedirect(ROUTES.LOGIN))
      .catch((error) => logger.error({ err: error }, 'Failed redirect'))
  }

  const forgotPassword = async (email: string) => {
    try {
      logger.info(`[AUTH] Attempting to request password reset for email ${email}`)
      setLastEmail(email)
      const result = await resetPassword({ username: email })
      if (result.nextStep.resetPasswordStep === 'CONFIRM_RESET_PASSWORD_WITH_CODE') {
        logger.info(`[AUTH] Successfully requested password reset for email ${email}`)
        setForgotPasswordStatus(ForgotPasswordStatus.NEW_PASSWORD_REQUIRED)
      } else {
        throw new Error(
          `Unknown "nextStep" after trying to request password reset: ${JSON.stringify(result.nextStep)}`,
        )
      }
    } catch (error) {
      logger.error({ err: error }, `[AUTH] Failed to request password reset for email ${email}`)
      if (isError(error)) {
        handleErrorChange(error)
      } else {
        handleErrorChange(new Error(GENERIC_ERROR_MESSAGE))
      }
    }
  }

  const forgotPasswordSubmit = async (confirmationCode: string, newPassword: string) => {
    try {
      logger.info(`[AUTH] Attempting to reset password for email ${lastEmail}`)
      await confirmResetPassword({
        username: lastEmail,
        confirmationCode,
        newPassword,
      })
      logger.info(`[AUTH] Successfully reset password for email ${lastEmail}`)
      setForgotPasswordStatus(ForgotPasswordStatus.NEW_PASSWORD_SUCCESS)
    } catch (error) {
      logger.error({ err: error }, `[AUTH] Failed to reset password for email ${lastEmail}`)
      if (isError(error)) {
        handleErrorChange(error)
      } else {
        handleErrorChange(new Error(GENERIC_ERROR_MESSAGE))
      }
    }
  }

  return (
    <AmplifyClientOAuthProvider clientInfo={clientInfo}>
      <GeneralContextProvider general={general}>
        <>
          <SeoHead title={t('ForgottenPasswordPage.title')} />

          <PageLayout
            variant="auth"
            hasBackButton={forgotPasswordStatus !== ForgotPasswordStatus.NEW_PASSWORD_SUCCESS}
          >
            <AccountContainer ref={accountContainerRef} className="flex flex-col gap-8 lg:gap-10">
              {forgotPasswordStatus === ForgotPasswordStatus.NEW_PASSWORD_REQUIRED ? (
                <NewPasswordForm
                  onSubmit={(verificationCode, newPassword) =>
                    forgotPasswordSubmit(verificationCode, newPassword)
                  }
                  onResend={() => forgotPassword(lastEmail)}
                  error={forgotPasswordError}
                  lastEmail={lastEmail}
                />
              ) : forgotPasswordStatus === ForgotPasswordStatus.INIT ? (
                <>
                  <ForgottenPasswordForm
                    onSubmit={(email: string) => forgotPassword(email)}
                    error={forgotPasswordError}
                    lastEmail={lastEmail}
                    setLastEmail={setLastEmail}
                  />
                  <HorizontalDivider />
                  <AccountLink variant="login" />
                </>
              ) : (
                <AccountSuccessAlert
                  title={t('ForgottenPasswordPage.successTitle')}
                  confirmLabel={t('ForgottenPasswordPage.goToLogin')}
                  onConfirm={onConfirm}
                />
              )}
            </AccountContainer>
          </PageLayout>
        </>
      </GeneralContextProvider>
    </AmplifyClientOAuthProvider>
  )
}

export default SsrAuthProviderHOC(ForgottenPasswordPage)
