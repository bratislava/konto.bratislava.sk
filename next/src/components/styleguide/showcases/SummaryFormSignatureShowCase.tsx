import { Typography } from '@bratislava/component-library'
import { SignatureRejectionReason } from 'openapi-clients/forms'

import { SignatureState } from '@/src/components/forms/signer/useFormSignature'
import { FormSignerStatus } from '@/src/components/forms/signer/useFormSignerLoader'
import SummaryFormSignatureView, {
  SummaryFormSignatureViewProps,
} from '@/src/components/forms/steps/Summary/SummaryFormSignatureView'
import { Stack } from '@/src/components/styleguide/Stack'
import { Wrapper } from '@/src/components/styleguide/Wrapper'

type Variant = {
  label: string
  description: string
  props: Partial<SummaryFormSignatureViewProps>
}

const defaultProps: SummaryFormSignatureViewProps = {
  signatureState: { kind: 'missing' },
  signerStatus: 'ready',
  isSignBlocked: false,
  isSignatureUploadAllowed: false,
  onSign: () => {},
  onSignWithFile: () => {},
  onRemove: () => {},
  onRetryVerification: () => {},
  onRetrySignerLoading: () => {},
}

/**
 * Every signature state except `rejected` (shown below for each reason). `notRequired` is left out, the signature
 * section is not rendered for forms that are not signed.
 */
const signatureStateVariants: Record<
  Exclude<SignatureState['kind'], 'rejected' | 'notRequired'>,
  Omit<Variant, 'props'>
> = {
  missing: {
    label: 'Missing',
    description: 'the form is not signed yet',
  },
  outdated: {
    label: 'Outdated',
    description: 'the form data changed after signing, the signature no longer matches it',
  },
  verifying: {
    label: 'Verifying',
    description: 'the signature is being verified with Slovensko.sk (up to ~20 s)',
  },
  verificationFailed: {
    label: 'Verification failed',
    description:
      'the verification request failed (network error, Slovensko.sk unavailable), the form cannot be sent until it is retried',
  },
  valid: {
    label: 'Valid',
    description: 'the signature was accepted, the form can be sent',
  },
}

const rejectionReasonDescriptions: Record<SignatureRejectionReason, string> = {
  [SignatureRejectionReason.UntrustedCertificate]:
    'signed with a certificate that is not meant for qualified signatures (e.g. a login or encryption certificate)',
  [SignatureRejectionReason.CertificateExpired]: 'the signing certificate has expired',
  [SignatureRejectionReason.CertificateRevoked]: 'the signing certificate was revoked',
  [SignatureRejectionReason.SignatureInvalid]: 'the signature does not match the signed document',
  [SignatureRejectionReason.NotSigned]: 'the container contains no signature (generic message)',
  [SignatureRejectionReason.MultipleSignatures]:
    'the container contains more than one signature (generic message)',
  [SignatureRejectionReason.Unexpected]:
    'Slovensko.sk returned a response that matches no known case (generic message)',
}

/** Every signer status except `ready`, which is used by all the other variants. */
const signerStatusVariants: Record<Exclude<FormSignerStatus, 'ready'>, Omit<Variant, 'props'>> = {
  loading: {
    label: 'Signer loading',
    description: 'the signer (D.Signer) is loading or detecting the supported platforms',
  },
  failed: {
    label: 'Signer loading failed',
    description: 'the signer could not be loaded',
  },
  notSupported: {
    label: 'Signer not supported',
    description: 'the signer does not support the platform (e.g. D.Bridge is not installed)',
  },
  inactive: {
    label: 'Read-only form',
    description: 'the form is read-only, the signer is not loaded',
  },
}

const variants: Variant[] = [
  ...Object.entries(signatureStateVariants).map(([kind, variant]) => ({
    ...variant,
    props: { signatureState: { kind } as SignatureState },
  })),
  ...Object.values(SignatureRejectionReason).map((reason) => ({
    label: `Rejected – ${reason}`,
    description: rejectionReasonDescriptions[reason],
    props: { signatureState: { kind: 'rejected' as const, reason } },
  })),
  ...Object.entries(signerStatusVariants).map(([signerStatus, variant]) => ({
    ...variant,
    props: { signerStatus: signerStatus as FormSignerStatus },
  })),
  {
    label: 'Signing blocked',
    description: 'the form has errors or the signer data is still loading',
    props: { isSignBlocked: true },
  },
  {
    label: 'Signature upload allowed (dev only)',
    description: 'window.__DEV_ALLOW_SIGNATURE_UPLOAD() was called in the browser console',
    props: { isSignatureUploadAllowed: true },
  },
]

const SummaryFormSignatureShowCase = () => {
  return (
    <Wrapper title="Summary Form Signature" direction="column">
      {variants.map(({ label, description, props }) => (
        <div key={label} className="flex flex-col items-start gap-1">
          <Typography variant="h5" as="h3">
            {label}
          </Typography>
          <Typography variant="p-small">Shown when {description}.</Typography>
          {/* White as in the form, the info alert is gray. */}
          <Stack direction="column" className="items-stretch bg-white">
            <SummaryFormSignatureView {...defaultProps} {...props} />
          </Stack>
        </div>
      ))}
    </Wrapper>
  )
}

export default SummaryFormSignatureShowCase
