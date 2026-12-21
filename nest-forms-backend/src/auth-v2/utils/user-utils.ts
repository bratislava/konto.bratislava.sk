import {
  hasMinimumTier,
  Identity,
} from '@konto-shared/utils/identity-verification'
import {
  CognitoUserAccountTypesEnum,
  CognitoUserAttributesTierEnum,
} from 'openapi-clients/city-account'

import { FormOwnerType } from '../../generated/prisma/client'
import { AuthUser, isAuthUser, User } from '../types/user'

/**
 * TODO(#1802 rollout): Return `user.cityAccountUser` directly once city-account returns `tier` and
 * `accountType`. Until then, fall back to Cognito.
 */
function identityOf(user: AuthUser) {
  const { tier, accountType } = user.cityAccountUser as Partial<Identity>
  if (tier != null && accountType != null) {
    return { tier, accountType }
  }
  const { userAttributes } = user.cognitoUser
  return {
    tier: userAttributes['custom:tier'],
    accountType: userAttributes['custom:account_type'],
  }
}

export function isUserVerified(user: AuthUser) {
  return hasMinimumTier(
    identityOf(user).tier,
    CognitoUserAttributesTierEnum.IdentityCard,
  )
}

const userFormOwnerTypeMap = {
  [CognitoUserAccountTypesEnum.Fo]: FormOwnerType.FO,
  [CognitoUserAccountTypesEnum.Po]: FormOwnerType.PO,
  [CognitoUserAccountTypesEnum.FoP]: FormOwnerType.PO,
} satisfies Record<CognitoUserAccountTypesEnum, FormOwnerType>

export function userToFormOwnerType(user: User) {
  if (!isAuthUser(user)) {
    return null
  }

  return userFormOwnerTypeMap[identityOf(user).accountType]
}

export function getUserIco(user: User) {
  if (!isAuthUser(user)) {
    return null
  }

  if ('ico' in user.cityAccountUser) {
    return user.cityAccountUser.ico
  }

  return null
}
