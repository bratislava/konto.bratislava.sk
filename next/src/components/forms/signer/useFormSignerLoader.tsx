import Script from 'next/script'
import React, { createContext, Fragment, PropsWithChildren, useContext, useState } from 'react'

import { useFormContext } from '@/src/components/forms/useFormContext'

/**
 * - `inactive`: the form is not signed or is read-only, the signer is not loaded.
 * - `loading`: the signer scripts are loading or the supported platforms are being detected.
 * - `failed`: a signer script could not be loaded, the loading can be retried.
 * - `notSupported`: the signer does not support the user's platform (e.g. D.Bridge is not installed).
 * - `ready`: the signer can be used.
 */
export type FormSignerStatus = 'inactive' | 'loading' | 'failed' | 'notSupported' | 'ready'

type FormSignerLoaderContextType = {
  status: FormSignerStatus
  retry: () => void
  platforms: string[] | null
}

const FormSignerLoaderContext = createContext<FormSignerLoaderContextType | undefined>(undefined)

enum LoadedStatus {
  False,
  True,
  Error,
}

enum SupportedStatusType {
  Unknown,
  Supported,
  NotSupported,
}

type SupportedStatus =
  | {
      status: SupportedStatusType.NotSupported | SupportedStatusType.Unknown
    }
  | {
      status: SupportedStatusType.Supported
      platforms: string[]
    }

const getSignerStatus = (
  loadingStatuses: LoadedStatus[],
  supportedStatus: SupportedStatus,
): Exclude<FormSignerStatus, 'inactive'> => {
  if (loadingStatuses.includes(LoadedStatus.Error)) {
    return 'failed'
  }
  // The supported platforms are detected only after all the scripts are loaded.
  if (!loadingStatuses.every((status) => status === LoadedStatus.True)) {
    return 'loading'
  }

  switch (supportedStatus.status) {
    case SupportedStatusType.Unknown:
      return 'loading'
    case SupportedStatusType.NotSupported:
      return 'notSupported'
    case SupportedStatusType.Supported:
      return 'ready'
    default: {
      const unhandled: never = supportedStatus
      throw new Error(`Unhandled supported status: ${JSON.stringify(unhandled)}`)
    }
  }
}

/**
 * This provider is responsible for loading the signer scripts and detecting whether the user's has installed all the
 * necessary parts for the signer to work.
 */
export const FormSignerLoaderProvider = ({
  children,
  nonce,
}: PropsWithChildren<{ nonce?: string }>) => {
  const { isSigned, isReadonly } = useFormContext()
  const [loadingStatuses, setLoadingStatuses] = useState({
    config: LoadedStatus.False,
    common: LoadedStatus.False,
    signer: LoadedStatus.False,
  })
  const [supportedStatus, setSupportedStatus] = useState<SupportedStatus>({
    status: SupportedStatusType.Unknown,
  })
  const [retryTimestamp, setRetryTimestamp] = useState<number | null>(null)

  if (!isSigned || isReadonly) {
    return (
      <FormSignerLoaderContext.Provider
        value={{
          status: 'inactive',
          platforms: null,
          retry: () => {},
        }}
      >
        {children}
      </FormSignerLoaderContext.Provider>
    )
  }

  const handleScriptsLoaded = () => {
    ditec.dSigXadesBpJs.detectSupportedPlatforms(null, {
      onSuccess: (result) => {
        if (result.length > 0) {
          setSupportedStatus({
            status: SupportedStatusType.Supported,
            platforms: result,
          })
        } else {
          setSupportedStatus({
            status: SupportedStatusType.NotSupported,
          })
        }
      },
      onError: () => {
        setSupportedStatus({
          status: SupportedStatusType.NotSupported,
        })
      },
    })
  }

  const updateLoadingStatus = (key: keyof typeof loadingStatuses, value: LoadedStatus) => {
    const newLoadingStatuses = { ...loadingStatuses, [key]: value }
    const allLoaded = Object.values(newLoadingStatuses).every(
      (status) => status === LoadedStatus.True,
    )
    if (allLoaded) {
      handleScriptsLoaded()
    }
    setLoadingStatuses(newLoadingStatuses)
  }

  const status = getSignerStatus(Object.values(loadingStatuses), supportedStatus)
  const platforms =
    supportedStatus.status === SupportedStatusType.Supported ? supportedStatus.platforms : null

  const retry = () => {
    setRetryTimestamp(Date.now())
    setSupportedStatus({
      status: SupportedStatusType.Unknown,
    })
    setLoadingStatuses({
      config: LoadedStatus.False,
      common: LoadedStatus.False,
      signer: LoadedStatus.False,
    })
  }

  // Postfixing the URL is a reliable way to force the browser to reload the script.
  const getUrl = (path: string) => (retryTimestamp ? `${path}?${retryTimestamp}` : path)

  return (
    <FormSignerLoaderContext.Provider value={{ status, retry, platforms }}>
      {/* Also a custom fragment key is needed to retry the library load. */}
      <Fragment key={retryTimestamp}>
        <Script
          src={getUrl('https://slovensko.sk/static/zep/dbridge_js/v1.0/config.js')}
          nonce={nonce}
          strategy="lazyOnload"
          onLoad={() => updateLoadingStatus('config', LoadedStatus.True)}
          onError={() => updateLoadingStatus('config', LoadedStatus.Error)}
        />
        {/* Scripts must be loaded one after another. Using `defer` is not enough. */}
        {loadingStatuses.config === LoadedStatus.True && (
          <Script
            src={getUrl('https://slovensko.sk/static/zep/dbridge_js/v1.0/dCommon.min.js')}
            nonce={nonce}
            strategy="lazyOnload"
            onLoad={() => updateLoadingStatus('common', LoadedStatus.True)}
            onError={() => updateLoadingStatus('common', LoadedStatus.Error)}
          />
        )}
        {loadingStatuses.config === LoadedStatus.True &&
          loadingStatuses.common === LoadedStatus.True && (
            <Script
              src={getUrl('https://slovensko.sk/static/zep/dbridge_js/v1.0/dSigXadesBp.min.js')}
              nonce={nonce}
              strategy="lazyOnload"
              onLoad={() => updateLoadingStatus('signer', LoadedStatus.True)}
              onError={() => updateLoadingStatus('signer', LoadedStatus.Error)}
            />
          )}
      </Fragment>
      {children}
    </FormSignerLoaderContext.Provider>
  )
}

export const useFormSignerLoader = () => {
  const context = useContext(FormSignerLoaderContext)
  if (!context) {
    throw new Error('useFormSignerLoader must be used within a FormSignerLoaderProvider')
  }

  return context
}
