export const Tier = {
  NEW: 'NEW',
  QUEUE_IDENTITY_CARD: 'QUEUE_IDENTITY_CARD',
  NOT_VERIFIED_IDENTITY_CARD: 'NOT_VERIFIED_IDENTITY_CARD',
  IDENTITY_CARD: 'IDENTITY_CARD',
  EID: 'EID',
} as const
export type Tier = (typeof Tier)[keyof typeof Tier]

export const AccountType = {
  PHYSICAL_ENTITY: 'fo',
  LEGAL_ENTITY: 'po',
  SELF_EMPLOYED_ENTITY: 'fo-p',
} as const
export type AccountType = (typeof AccountType)[keyof typeof AccountType]

export const VERIFIED_TIERS_ASCENDING = ['IDENTITY_CARD', 'EID'] as const satisfies readonly Tier[]
export type VerifiedTier = (typeof VERIFIED_TIERS_ASCENDING)[number]

const verifiedTierRank = (tier: Tier): number =>
  (VERIFIED_TIERS_ASCENDING as readonly Tier[]).indexOf(tier)

export const hasMinimumTier = (tier: Tier | null | undefined, minTier: VerifiedTier): boolean =>
  !!tier && verifiedTierRank(tier) >= verifiedTierRank(minTier)

export interface IdentityRequirement {
  minTier: VerifiedTier
  accountTypes: readonly AccountType[]
}

export interface Identity {
  tier: Tier | null | undefined
  /**
   * Take it from city-account (the database), not from Cognito: users can change their own
   * `custom:account_type`.
   */
  accountType: AccountType | null | undefined
}

/** True if the identity has at least `minTier` and one of `accountTypes`. */
export const isAuthorized = (
  { tier, accountType }: Identity,
  { minTier, accountTypes }: IdentityRequirement,
): boolean =>
  hasMinimumTier(tier, minTier) && accountType != null && accountTypes.includes(accountType)
