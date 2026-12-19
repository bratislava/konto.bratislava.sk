import { AccountType } from '@konto-shared/utils/identity-verification'

import { CognitoUserAttributesTierEnum } from '../../generated/prisma/enums'
import {
  CognitoGetUserData,
  CognitoGetUserDataWithTier,
  CognitoUserAttributesEnum,
} from '../../utils/global-dtos/cognito.dto'

export const cognitoUserDataFactory = (
  overrides: Partial<CognitoGetUserData> = {}
): CognitoGetUserData => ({
  sub: 'sub-id',
  idUser: 'sub-id',
  email: 'test@example.com',
  Enabled: true,
  [CognitoUserAttributesEnum.ACCOUNT_TYPE]: AccountType.PHYSICAL_ENTITY,
  ...overrides,
})

export const cognitoUserDataWithTierFactory = (
  overrides: Partial<CognitoGetUserDataWithTier> = {}
): CognitoGetUserDataWithTier =>
  Object.assign(cognitoUserDataFactory(), { tier: CognitoUserAttributesTierEnum.NEW }, overrides)
