import { CognitoUserAttributesTierEnum } from '../generated/prisma/enums'

export type UnverifiedTier =
  | typeof CognitoUserAttributesTierEnum.NEW
  | typeof CognitoUserAttributesTierEnum.QUEUE_IDENTITY_CARD
  | typeof CognitoUserAttributesTierEnum.NOT_VERIFIED_IDENTITY_CARD

export enum IdentityVerificationRevokeReasonEnum {
  ACCOUNT_DEACTIVATED = 'ACCOUNT_DEACTIVATED',
  BIRTH_NUMBER_REMOVED = 'BIRTH_NUMBER_REMOVED',
}
