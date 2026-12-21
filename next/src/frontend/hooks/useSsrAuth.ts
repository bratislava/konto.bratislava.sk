import { AccountType, hasMinimumTier, Tier } from '@konto-shared/utils/identity-verification'
import { useContext } from 'react'

import { SsrAuthContext } from '@/src/components/logic/SsrAuthContext'

export const useSsrAuth = () => {
  const ssrAuthContext = useContext(SsrAuthContext)
  if (!ssrAuthContext) {
    throw new Error('useSsrAuth must be used within a SsrAuthProviderHOC')
  }

  const { userAttributes } = ssrAuthContext
  const tier = userAttributes?.['custom:tier']
  const accountType = userAttributes?.['custom:account_type']

  return {
    ...ssrAuthContext,
    accountType,
    isLegalEntity:
      accountType === AccountType.SELF_EMPLOYED_ENTITY || accountType === AccountType.LEGAL_ENTITY,
    tierStatus: {
      tier,
      isIdentityVerificationNotYetAttempted: !tier || tier === Tier.NEW,
      isInQueue: tier === Tier.QUEUE_IDENTITY_CARD,
      isNotVerifiedIdentityCard: tier === Tier.NOT_VERIFIED_IDENTITY_CARD,
      isIdentityVerified: hasMinimumTier(tier, Tier.IDENTITY_CARD),
    },
  }
}
