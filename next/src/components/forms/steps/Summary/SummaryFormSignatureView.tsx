import { Button, Typography } from '@bratislava/component-library'
import { useTranslation } from 'next-i18next/pages'
import { PropsWithChildren, ReactNode } from 'react'
import { FileTrigger } from 'react-aria-components/FileTrigger'

import { SignatureState } from '@/src/components/forms/signer/useFormSignature'
import { FormSignerStatus } from '@/src/components/forms/signer/useFormSignerLoader'
import { useSignatureRejectionMessage } from '@/src/components/forms/signer/useSignatureRejectionMessage'
import Icon from '@/src/components/icon-components/Icon'
import Alert, { AlertProps } from '@/src/components/simple-components/Alert'
import DropdownMenu from '@/src/components/simple-components/DropdownMenu/DropdownMenu'
import Spinner from '@/src/components/simple-components/Spinner'

/**
 * TODO: MenuDropdown position fix
 */

type SignatureAlertContentProps = PropsWithChildren<{
  isSignDisabled: boolean
  onSign: () => void
  onRemove: () => void
}>

const SignatureAlertContent = ({
  isSignDisabled,
  onSign,
  onRemove,
  children,
}: SignatureAlertContentProps) => {
  const { t } = useTranslation()

  return (
    <div className="flex w-full">
      <span className="grow">{children}</span>
      <div className="ml-2 shrink-0">
        <DropdownMenu
          buttonTrigger={
            <Button
              variant="icon-wrapped-negative-margin"
              size="small"
              icon={<Icon name="menu-kebab" />}
              aria-label={t('SummaryFormSignature.aria.menu')}
            />
          }
          items={[
            {
              title: t('SummaryFormSignature.menu.signAgain'),
              icon: <Icon name="edit" className="size-6" />,
              onPress: onSign,
              isDisabled: isSignDisabled,
            },
            {
              title: t('SummaryFormSignature.menu.remove'),
              icon: <Icon name="bin" className="size-6" />,
              onPress: onRemove,
              itemClassName: 'text-negative-700',
            },
          ]}
        />
      </div>
    </div>
  )
}

export type SummaryFormSignatureViewProps = {
  signatureState: SignatureState
  /** `inactive` for read-only forms. */
  signerStatus: FormSignerStatus
  /** Signing is not possible even with a ready signer: the form has errors or the signer data is still loading. */
  isSignBlocked: boolean
  isSignatureUploadAllowed: boolean
  onSign: () => void
  onSignWithFile: (files: FileList | null) => void
  onRemove: () => void
  onRetryVerification: () => void
  onRetrySignerLoading: () => void
}

/**
 * Renders the signature section of the form summary for the given state. It does not use any form context, so all its
 * states can be shown in the styleguide.
 */
const SummaryFormSignatureView = ({
  signatureState,
  signerStatus,
  isSignBlocked,
  isSignatureUploadAllowed,
  onSign,
  onSignWithFile,
  onRemove,
  onRetryVerification,
  onRetrySignerLoading,
}: SummaryFormSignatureViewProps) => {
  const { t } = useTranslation()
  const getSignatureRejectionMessage = useSignatureRejectionMessage()

  const isSignerLoading = signerStatus === 'loading'
  const isSignDisabled = signerStatus !== 'ready' || isSignBlocked

  const signAgainButton = (
    <Button variant="link" isLoading={isSignerLoading} isDisabled={isSignDisabled} onPress={onSign}>
      {t('SummaryFormSignature.signAgain')}
    </Button>
  )

  const signatureAlert = (type: AlertProps['type'], message: ReactNode, icon?: ReactNode) => (
    <Alert
      type={type}
      icon={icon}
      message={
        <SignatureAlertContent isSignDisabled={isSignDisabled} onSign={onSign} onRemove={onRemove}>
          {message}
        </SignatureAlertContent>
      }
      className="min-w-full"
    />
  )

  const renderSignatureState = () => {
    switch (signatureState.kind) {
      case 'notRequired':
        // The component is rendered only for signed forms.
        return null
      case 'missing':
        return (
          <Button
            variant="outline"
            isLoading={isSignerLoading}
            isDisabled={isSignDisabled}
            onPress={onSign}
          >
            {t('SummaryFormSignature.signDocument')}
          </Button>
        )
      case 'outdated':
        return signatureAlert(
          'warning',
          <>
            {t('SummaryFormSignature.outdated')} {signAgainButton}
          </>,
        )
      case 'verifying':
        return signatureAlert(
          'info',
          <span role="status">{t('SummaryFormSignature.verificationPending')}</span>,
          // Verification can take up to ~20 s, the spinner shows that it is still in progress.
          <span className="flex size-6 items-center justify-center" aria-hidden>
            <Spinner size="sm" className="border-gray-300 border-t-gray-700" />
          </span>,
        )
      case 'verificationFailed':
        return signatureAlert(
          'error',
          <>
            {t('SummaryFormSignature.verificationFailed')}{' '}
            <Button variant="link" onPress={onRetryVerification}>
              {t('SummaryFormSignature.retry')}
            </Button>
          </>,
        )
      case 'rejected':
        return signatureAlert(
          'error',
          <>
            {getSignatureRejectionMessage(signatureState.reason)} {signAgainButton}
          </>,
        )
      case 'valid':
        return signatureAlert('success', t('SummaryFormSignature.success'))
      default: {
        const unhandled: never = signatureState
        throw new Error(`Unhandled signature state: ${JSON.stringify(unhandled)}`)
      }
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <Typography variant="h3">{t('SummaryFormSignature.title')}</Typography>
        <Typography variant="p-small">{t('SummaryFormSignature.description')}</Typography>
      </div>
      {signerStatus === 'notSupported' && (
        <Alert
          type="error"
          message={
            <>
              {t('SummaryFormSignature.notSupportedPlatform.message')}{' '}
              <Button href="https://www.slovensko.sk/sk/na-stiahnutie" variant="link">
                {t('SummaryFormSignature.notSupportedPlatform.linkText')}
              </Button>
            </>
          }
          className="min-w-full"
        />
      )}
      {signerStatus === 'failed' && (
        <Alert
          type="error"
          message={
            <>
              {t('SummaryFormSignature.loaderError')}{' '}
              <Button variant="link" onPress={onRetrySignerLoading}>
                {t('SummaryFormSignature.retry')}
              </Button>
            </>
          }
          className="min-w-full"
        />
      )}
      {renderSignatureState()}
      {isSignatureUploadAllowed && (
        <FileTrigger
          onSelect={onSignWithFile}
          acceptedFileTypes={['.asice']}
          allowsMultiple={false}
        >
          {/* The upload replaces the signer, so it does not depend on whether the signer is ready. */}
          <Button variant="outline" isDisabled={signerStatus === 'inactive'}>
            {t('SummaryFormSignature.devUploadSignature')}
          </Button>
        </FileTrigger>
      )}
    </div>
  )
}

export default SummaryFormSignatureView
