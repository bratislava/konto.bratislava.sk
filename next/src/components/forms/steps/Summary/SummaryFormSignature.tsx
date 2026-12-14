import { useMemo } from 'react'

import { useFormSignature } from '@/src/components/forms/signer/useFormSignature'
import { useFormSignerLoader } from '@/src/components/forms/signer/useFormSignerLoader'
import SummaryFormSignatureView from '@/src/components/forms/steps/Summary/SummaryFormSignatureView'
import { useFormSummary } from '@/src/components/forms/steps/Summary/useFormSummary'
import { isFormSigningDisabled } from '@/src/frontend/utils/formSummary'

const SummaryFormSignature = () => {
  const { status: signerStatus, retry: retrySignerLoading } = useFormSignerLoader()
  const {
    sign,
    signWithFile,
    remove,
    isSignatureUploadAllowed,
    getSignatureState,
    retrySignatureVerification,
    getSingerDataIsPending,
  } = useFormSignature()
  const { getValidatedSummary } = useFormSummary()

  const signatureState = useMemo(() => getSignatureState(), [getSignatureState])

  return (
    <SummaryFormSignatureView
      signatureState={signatureState}
      signerStatus={signerStatus}
      isSignBlocked={getSingerDataIsPending || isFormSigningDisabled(getValidatedSummary())}
      isSignatureUploadAllowed={isSignatureUploadAllowed}
      onSign={() => sign()}
      onSignWithFile={(files) => signWithFile(files)}
      onRemove={() => remove()}
      onRetryVerification={() => retrySignatureVerification()}
      onRetrySignerLoading={() => retrySignerLoading()}
    />
  )
}

export default SummaryFormSignature
