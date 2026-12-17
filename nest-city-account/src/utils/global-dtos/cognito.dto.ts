import { UserStatusType } from '@aws-sdk/client-cognito-identity-provider'
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsDefined, IsEnum, IsOptional, IsString } from 'class-validator'

import { CognitoUserAttributesTierEnum } from '../../generated/prisma/enums'
import { OAuth2ClientName } from '../../oauth2/oauth2-client-name.enum'

export enum CognitoUserAccountTypesEnum {
  PHYSICAL_ENTITY = 'fo', // fyzicka osoba
  LEGAL_ENTITY = 'po', // pravnicka osoba
  SELF_EMPLOYED_ENTITY = 'fo-p', // fyzicka osoba - podnikatel
}

export enum CognitoUserAttributesEnum {
  TIER = 'custom:tier',
  BIRTH_NUMBER = 'custom:birthNumber',
  RC_OP_VERIFIED_DATE = 'custom:rc_op_verified_date',
  IFO = 'custom:ifo',
  ACCOUNT_TYPE = 'custom:account_type',
  OAUTH_ORIGIN_CLIENT_ID = 'custom:origin_client_id',
  OAUTH_ORIGIN_CLIENT_NAME = 'custom:origin_client_name',
}

export class CognitoGetUserAttributesData {
  @ApiProperty({
    description: 'Id from cognito',
    default: '9e7791b2-787b-4b93-8473-94a70a516025',
  })
  @IsString()
  @IsDefined()
  sub!: string

  @ApiPropertyOptional({
    description: 'Is email verified in cognito?',
    default: 'true',
  })
  @IsString()
  @IsOptional()
  email_verified?: string

  @ApiPropertyOptional({
    description: 'Usually name of the company',
    example: 'Company s.r.o.',
  })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiProperty({
    description: 'Which type of account it is?',
    enum: CognitoUserAccountTypesEnum,
    enumName: 'CognitoUserAccountTypesEnum',
    default: CognitoUserAccountTypesEnum.PHYSICAL_ENTITY,
  })
  @IsEnum(CognitoUserAccountTypesEnum)
  @IsDefined()
  [CognitoUserAttributesEnum.ACCOUNT_TYPE]: CognitoUserAccountTypesEnum;

  @ApiPropertyOptional({
    description: 'client_id of the oAuth origin',
  })
  @IsString()
  @IsOptional()
  [CognitoUserAttributesEnum.OAUTH_ORIGIN_CLIENT_ID]?: string;

  @ApiPropertyOptional({
    description: `Name of the oAuth origin corresponding to the ${CognitoUserAttributesEnum.OAUTH_ORIGIN_CLIENT_ID}`,
    example: OAuth2ClientName.DPB,
  })
  @IsString()
  @IsOptional()
  [CognitoUserAttributesEnum.OAUTH_ORIGIN_CLIENT_NAME]?: string

  @ApiPropertyOptional({
    description: 'First name',
    default: 'Jožko',
  })
  @IsString()
  @IsOptional()
  given_name?: string

  @ApiPropertyOptional({
    description: 'Last name',
    default: 'Bratislavský',
  })
  @IsString()
  @IsOptional()
  family_name?: string

  @ApiProperty({
    description: 'email',
    default: 'janko.bratislavsky@bratislava.sk',
  })
  @IsString()
  @IsDefined()
  email: string
}

export class CognitoGetUserData extends CognitoGetUserAttributesData {
  @ApiProperty({
    description: 'User Id from cognito, same as sub',
    default: '9e7791b2-787b-4b93-8473-94a70a516025',
  })
  idUser!: string

  @ApiPropertyOptional({
    description: 'User create date',
    default: '2022-01-01 00:00:00',
  })
  UserCreateDate?: Date

  @ApiPropertyOptional({
    description: 'User updated date',
    default: '2022-01-01 00:00:00',
  })
  UserLastModifiedDate?: Date

  @ApiProperty({
    description: 'Is user enabled?',
    default: true,
  })
  Enabled!: boolean

  @ApiPropertyOptional({
    description: 'Cognito confirmation statue',
    enum: UserStatusType,
    enumName: 'CognitoUserStatusEnum',
    default: UserStatusType.CONFIRMED,
  })
  UserStatus?: UserStatusType
}

/**
 * The user `CognitoStrategy` puts on the request: Cognito's data, with the account type and the tier
 * from the database. Cognito `custom:tier` is only a cache that city-account writes; never read it.
 */
export class CognitoGetUserDataWithTier extends CognitoGetUserData {
  @ApiProperty({
    description: 'Verification tier from the database.',
    enum: CognitoUserAttributesTierEnum,
    enumName: 'CognitoUserAttributesTierEnum',
    default: CognitoUserAttributesTierEnum.IDENTITY_CARD,
  })
  tier!: CognitoUserAttributesTierEnum
}

export interface CognitoAccessTokenDto {
  sub: string
  device_key: string
  iss: string
  client_id: string
  aud?: string // Optional: present in ID tokens, may be present in customized access tokens
  origin_jti: string
  event_id: string
  token_use: CognitoTokenType
  scope: string
  auth_time: number
  exp: number
  iat: number
  jti: string
  username: string
}

enum CognitoTokenType {
  ID = 'id',
  ACCESS = 'access',
}
