'use client'

import { cognitoUserPoolsTokenProvider } from 'aws-amplify/auth/cognito'
import { isAxiosError } from 'axios'
import { ClientInfoResponseDto } from 'openapi-clients/city-account'
import { createContext, PropsWithChildren, useContext } from 'react'

import { axiosInstance } from '@/src/clients/axios-instance'
import { cityAccountClient } from '@/src/clients/city-account'
import { environment } from '@/src/environment'
import { useOAuthParams } from '@/src/frontend/hooks/useOAuthParams'
import logger from '@/src/frontend/utils/logger'

export const useOAuthGetContext = (clientInfo: ClientInfoResponseDto | null) => {
  const { authRequestId, isIdentityVerificationRequired } = useOAuthParams()

  const isOAuthLogin = !!clientInfo

  const handlePostOAuthTokens = async () => {
    logger.info(`[AUTH] Storing tokens to BE`)

    const { refreshToken } = (await cognitoUserPoolsTokenProvider.authTokenStore.loadTokens()) ?? {}

    if (!refreshToken || !authRequestId) {
      logger.error(`[AUTH] Missing refreshToken or authRequestId in handlePostOAuthTokens`)

      return
    }

    try {
      await cityAccountClient.oAuth2ControllerStoreTokens(
        {
          refreshToken,
          authRequestId,
        },
        { authStrategy: 'authOnly' },
      )
    } catch (error) {
      logger.error(`[AUTH] Error while storing tokens to BE: ${error}`)
    }
  }

  // Uses XMLHttpRequest (XHR) rather than a page navigation, so the request
  // carries the user's bearer token. The response holds the client redirect URL,
  // with the code or an OAuth2 error.
  const continueToClient = async () => {
    if (!authRequestId) {
      logger.error(`[AUTH] Missing authRequestId in continueToClient`)

      return
    }

    try {
      const { data } = await axiosInstance.get<{ redirectUrl: string }>(
        `${environment.cityAccountUrl}/oauth2/continue`,
        { params: { authRequestId }, authStrategy: 'authOnly' },
      )
      window.location.assign(data.redirectUrl)
    } catch (error) {
      const errorRedirectUrl = isAxiosError<{ redirectUrl?: string } | null>(error)
        ? error.response?.data?.redirectUrl
        : undefined
      if (errorRedirectUrl) {
        window.location.assign(errorRedirectUrl)

        return
      }
      logger.error(`[AUTH] Error while calling Continue endpoint: ${error}`)
    }
  }

  const storeTokensAndRedirect = async () => {
    await handlePostOAuthTokens()

    logger.info(`[AUTH] Calling Continue endpoint`)
    await continueToClient()
  }

  const clientTitle = clientInfo?.clientName
    ? {
        DPB: 'DPB',
        PAAS_MPA: 'PAAS',
      }[clientInfo.clientName]
    : undefined

  return {
    isOAuthLogin,
    clientInfo,
    clientTitle,
    storeTokensAndRedirect,
    isIdentityVerificationRequired,
  }
}

export const AmplifyClientOAuthContext = createContext<
  ReturnType<typeof useOAuthGetContext> | undefined
>(undefined)

// https://docs.amplify.aws/nextjs/build-a-backend/server-side-rendering/#configure-amplify-library-for-client-side-usage
export const AmplifyClientOAuthProvider = ({
  clientInfo,
  children,
}: PropsWithChildren<{ clientInfo: ClientInfoResponseDto | null }>) => {
  const context = useOAuthGetContext(clientInfo)

  return (
    <AmplifyClientOAuthContext.Provider value={context}>
      {children}
    </AmplifyClientOAuthContext.Provider>
  )
}

export const useAmplifyClientOAuthContext = () => {
  const context = useContext(AmplifyClientOAuthContext)
  if (!context) {
    throw new Error('useAmplifyClientOauthContext must be used within a AmplifyClientOAuthProvider')
  }

  return context
}
