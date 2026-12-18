import { updateUserAttributes } from 'aws-amplify/auth'
import { useTranslation } from 'next-i18next/pages'
import { useRef, useState } from 'react'

import { cityAccountClient } from '@/src/clients/city-account'
import { strapiClient } from '@/src/clients/graphql-strapi'
import IdentityVerificationOfPhysicalEntityForm, {
  IdentityVerificationOfPhysicalEntityFormData,
} from '@/src/components/auth-forms/IdentityVerificationOfPhysicalEntityForm'
import IdentityVerificationOutageAlert from '@/src/components/auth-forms/IdentityVerificationOutageAlert'
import LegalPersonVerificationPageContent from '@/src/components/auth-forms/LegalPersonVerificationPageContent'
import AccountContainer from '@/src/components/layouts/AccountContainer'
import PageLayout from '@/src/components/layouts/PageLayout'
import { GeneralContextProvider } from '@/src/components/logic/GeneralContextProvider'
import { SsrAuthProviderHOC } from '@/src/components/logic/SsrAuthContext'
import AccountSuccessAlert from '@/src/components/segments/AccountSuccessAlert/AccountSuccessAlert'
import SeoHead from '@/src/components/simple-components/SeoHead'
import {
  AmplifyClientOAuthProvider,
  useOAuthGetContext,
} from '@/src/frontend/hooks/useAmplifyClientOAuthContext'
import { useQueryParamRedirect } from '@/src/frontend/hooks/useQueryParamRedirect'
import { useRefreshServerSideProps } from '@/src/frontend/hooks/useRefreshServerSideProps'
import { useSsrAuth } from '@/src/frontend/hooks/useSsrAuth'
import { useUserUpdateBloomreachData } from '@/src/frontend/hooks/useUser'
import { amplifyGetServerSideProps } from '@/src/frontend/utils/amplifyServer'
import { ErrorWithName, GENERIC_ERROR_MESSAGE, isError } from '@/src/frontend/utils/errors'
import { fetchClientInfo } from '@/src/frontend/utils/fetchClientInfo'
import logger from '@/src/frontend/utils/logger'
import { slovakServerSideTranslations } from '@/src/frontend/utils/slovakServerSideTranslations'
import { AuthPageCommonProps } from '@/src/pages/prihlasenie'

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
  { requiresSignIn: true, redirectQueryParam: true },
)

const IdentityVerificationPage = ({ general, clientInfo }: AuthPageCommonProps) => {
  const { t } = useTranslation()

  const { redirect } = useQueryParamRedirect()
  const [lastRc, setLastRc] = useState('')
  const [lastIdCard, setLastIdCard] = useState('')

  const { isOAuthLogin, clientTitle, storeTokensAndRedirect, isIdentityVerificationRequired } =
    useOAuthGetContext(clientInfo)

  const [identityVerificationError, setIdentityVerificationError] = useState<Error | null>(null)
  // TODO fix is legal entity
  const { tierStatus, isLegalEntity } = useSsrAuth()

  const { refreshData } = useRefreshServerSideProps(tierStatus)
  const { updateBloomreachData } = useUserUpdateBloomreachData()

  const accountContainerRef = useRef<HTMLDivElement>(null)

  const handleErrorChange = (error: Error | null) => {
    setIdentityVerificationError(error)

    if (error) {
      accountContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  const verifyIdentityAndRefreshUserData = async (
    data: IdentityVerificationOfPhysicalEntityFormData,
  ) => {
    setLastRc(data.rc)
    setLastIdCard(data.idCard)
    handleErrorChange(null)

    try {
      await updateUserAttributes({
        userAttributes: {
          given_name: data.givenName,
          family_name: data.familyName,
        },
      })
      await updateBloomreachData()

      await cityAccountClient.verificationControllerVerifyBirthNumberAndIdentityCard(
        {
          birthNumber: data.rc.replace('/', ''),
          identityCard: data.idCard.toUpperCase(),
          turnstileToken: data.turnstileToken,
        },
        { authStrategy: 'authOnly' },
      )
      // give the queue a few seconds to process the verification
      await new Promise((resolve) => {
        setTimeout(resolve, 8000)
      })
      // status will be set according to current cognito tier - pending if still processing
      await refreshData()
      if (tierStatus.isNotVerifiedIdentityCard) {
        handleErrorChange(
          new ErrorWithName(
            'Unsuccessful identity verification',
            'unsuccessful-identity-verification',
          ),
        )
      }
    } catch (error) {
      if (isError(error)) {
        handleErrorChange(error)
      } else {
        logger.error(
          { err: error },
          `${GENERIC_ERROR_MESSAGE} - unexpected object thrown in verifyIdentityAndRefreshUserData:`,
        )
        handleErrorChange(new Error('Unknown error'))
      }
    }
  }

  return (
    <AmplifyClientOAuthProvider clientInfo={clientInfo}>
      <GeneralContextProvider general={general}>
        <>
          <SeoHead title={t('IdentityVerificationPage.title')} />

          <PageLayout variant="auth">
            <AccountContainer ref={accountContainerRef}>
              {(tierStatus.isIdentityVerificationNotYetAttempted ||
                tierStatus.isNotVerifiedIdentityCard) && (
                <>
                  {isLegalEntity ? (
                    <LegalPersonVerificationPageContent
                      showSkipButton={!isIdentityVerificationRequired}
                    />
                  ) : (
                    <IdentityVerificationOfPhysicalEntityForm
                      onSubmit={verifyIdentityAndRefreshUserData}
                      error={identityVerificationError}
                      showSkipButton={!isIdentityVerificationRequired}
                    />
                  )}
                </>
              )}
              {tierStatus.isInQueue && (
                <AccountSuccessAlert
                  variant="pending"
                  title={t('IdentityVerificationPage.fo.pending.title')}
                  {...(isOAuthLogin
                    ? {
                        confirmLabel: t('auth.continueToOauthOrigin', { clientTitle }),
                        onConfirm: () => {
                          // TODO OAuth: What to do here whe identity verification is pending?
                        },
                        description:
                          lastRc && lastIdCard
                            ? t('IdentityVerificationPage.fo.pendingOauth.content', {
                                rc: lastRc,
                                idCard: lastIdCard,
                                clientTitle,
                              })
                            : t('IdentityVerificationPage.fo.pendingOauth.contentWithoutData', {
                                clientTitle,
                              }),
                      }
                    : {
                        confirmLabel: t('auth.continueToAccount'),
                        onConfirm: () => {
                          redirect()
                        },
                        description:
                          lastRc && lastIdCard
                            ? t('IdentityVerificationPage.fo.pending.content', {
                                rc: lastRc,
                                idCard: lastIdCard,
                              })
                            : t('IdentityVerificationPage.fo.pending.contentWithoutData'),
                      })}
                >
                  {/* TODO remove this temporary alert when state registers are fixed. */}
                  <IdentityVerificationOutageAlert />
                </AccountSuccessAlert>
              )}

              {tierStatus.isIdentityVerified && (
                <AccountSuccessAlert
                  variant="success"
                  title={t('IdentityVerificationPage.successTitle')}
                  description={
                    isLegalEntity
                      ? t('IdentityVerificationPage.fopPo.successContent')
                      : lastRc &&
                        lastIdCard &&
                        t('IdentityVerificationPage.fo.successContent', {
                          rc: lastRc,
                          idCard: lastIdCard,
                        })
                  }
                  {...(isOAuthLogin
                    ? {
                        confirmLabel: t('auth.continueToOauthOrigin', { clientTitle }),
                        onConfirm: () => {
                          storeTokensAndRedirect()
                        },
                      }
                    : {
                        confirmLabel: t('auth.continueToAccount'),
                        onConfirm: () => {
                          redirect()
                        },
                      })}
                />
              )}
            </AccountContainer>
          </PageLayout>
        </>
      </GeneralContextProvider>
    </AmplifyClientOAuthProvider>
  )
}

export default SsrAuthProviderHOC(IdentityVerificationPage)
