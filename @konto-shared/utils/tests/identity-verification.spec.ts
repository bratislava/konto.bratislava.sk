import { describe, expect, it } from 'vitest'

import { hasMinimumTier, isAuthorized, Tier } from '../src/identity-verification'

describe('hasMinimumTier', () => {
  it.each<[Tier | null | undefined, boolean, boolean]>([
    // tier, satisfies IDENTITY_CARD, satisfies EID
    [null, false, false],
    [undefined, false, false],
    ['NEW', false, false],
    ['QUEUE_IDENTITY_CARD', false, false],
    ['NOT_VERIFIED_IDENTITY_CARD', false, false],
    ['IDENTITY_CARD', true, false],
    ['EID', true, true],
  ])('%s satisfies IDENTITY_CARD: %s, EID: %s', (tier, identityCard, eid) => {
    expect(hasMinimumTier(tier, 'IDENTITY_CARD')).toBe(identityCard)
    expect(hasMinimumTier(tier, 'EID')).toBe(eid)
  })
})

describe('isAuthorized', () => {
  const requirement = { minTier: 'IDENTITY_CARD', accountTypes: ['fo'] } as const

  it('should allow an fo account verified by eID', () => {
    expect(isAuthorized({ tier: 'EID', accountType: 'fo' }, requirement)).toBe(true)
  })

  it('should not allow a verified legal person', () => {
    expect(isAuthorized({ tier: 'EID', accountType: 'po' }, requirement)).toBe(false)
    expect(isAuthorized({ tier: 'EID', accountType: 'fo-p' }, requirement)).toBe(false)
  })

  it('should not allow an unverified fo account', () => {
    expect(isAuthorized({ tier: 'QUEUE_IDENTITY_CARD', accountType: 'fo' }, requirement)).toBe(
      false,
    )
  })

  it('should not allow an unknown account type', () => {
    expect(isAuthorized({ tier: 'EID', accountType: undefined }, requirement)).toBe(false)
  })
})
