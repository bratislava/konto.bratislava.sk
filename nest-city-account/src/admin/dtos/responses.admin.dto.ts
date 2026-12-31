import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator'

import { CognitoUserAttributesTierEnum } from '../../generated/prisma/enums'
import { CognitoUserAccountTypesEnum } from '../../utils/global-dtos/cognito.dto'

export class UserVerifyState {
  @ApiPropertyOptional({
    description: "Id of given user's email, if exists",
  })
  @IsString()
  @IsOptional()
  externalId?: string | null

  @ApiPropertyOptional({
    description: 'Type of user.',
    example: CognitoUserAccountTypesEnum.LEGAL_ENTITY,
    enum: CognitoUserAccountTypesEnum,
    enumName: 'CognitoUserAccountTypesEnum',
  })
  @IsEnum(CognitoUserAccountTypesEnum)
  @IsOptional()
  type?: CognitoUserAccountTypesEnum

  @ApiProperty({
    description: 'Marks if the user with given email is in database.',
    example: true,
  })
  @IsBoolean()
  isInDatabase!: boolean

  @ApiProperty({
    description: 'Marks if the user with given email is in cognito.',
    example: true,
  })
  @IsBoolean()
  isInCognito!: boolean

  @ApiPropertyOptional({
    description: 'Current cognito tier, marks the status of verifying.',
    example: CognitoUserAttributesTierEnum.NOT_VERIFIED_IDENTITY_CARD,
    enum: CognitoUserAttributesTierEnum,
    enumName: 'CognitoUserAttributesTierEnum',
  })
  @IsEnum(CognitoUserAttributesTierEnum)
  @IsOptional()
  cognitoTier?: CognitoUserAttributesTierEnum

  @ApiPropertyOptional({
    description:
      'If set, then this number was used for verifying, but is already in our database for other user.',
    example: '7902301011',
  })
  @IsString()
  @IsOptional()
  birthNumberAlreadyExists?: string

  @ApiPropertyOptional({
    description:
      'If set, then this number was used for verifying, but is already in our database for other user.',
    example: '7902301011',
  })
  @IsString()
  @IsOptional()
  birthNumberIcoAlreadyExists?: string

  @ApiProperty({
    description: 'Marks if the user with given email is verified.',
    example: false,
  })
  @IsBoolean()
  isVerified!: boolean

  @ApiPropertyOptional({
    description: 'Possible cause of the verify error.',
    example: 'TODO',
  })
  @IsString()
  @IsOptional()
  possibleCause?: string
}

export class OnlySuccessDto {
  @ApiProperty({
    description: 'Marks if the operation has been successful',
    example: true,
  })
  @IsBoolean()
  success!: boolean
}

export class ResponseValidatePhysicalEntityRfoDto {
  @ApiProperty({
    description: 'Entity data (updated if new info was found in state registry)',
    example: {},
  })
  //TODO: add types
  physicalEntity: unknown

  @ApiProperty({
    description: 'Data received from RFO',
    example: {},
  })
  //TODO: add types
  rfoData: unknown

  @ApiProperty({
    description: 'Data received from UPVS',
    example: {},
  })
  //TODO: add types
  upvsResult: unknown
}

export enum UnverifySkipReasonEnum {
  MISSING_BIRTH_NUMBER = 'MISSING_BIRTH_NUMBER',
}

export class UnverifySkippedUserDto {
  @ApiProperty({ description: 'Cognito id of the user' })
  @IsString()
  externalId!: string

  @ApiProperty({
    enum: UnverifySkipReasonEnum,
    enumName: 'UnverifySkipReasonEnum',
  })
  @IsEnum(UnverifySkipReasonEnum)
  reason!: UnverifySkipReasonEnum
}

export class UnverifyUsersStatsDto {
  @ApiProperty({ description: 'Users whose PhysicalEntity has a URI' })
  @IsInt()
  withUri!: number

  @ApiProperty({ description: 'Users whose PhysicalEntity has no URI' })
  @IsInt()
  withoutUri!: number

  @ApiProperty({ description: 'Users whose PhysicalEntity was rejected by the IAM lookup' })
  @IsInt()
  iamRejected!: number

  @ApiProperty({ description: 'Users whose current delivery preference is CITY_ACCOUNT' })
  @IsInt()
  cityAccountPreference!: number

  @ApiProperty({ description: 'Users whose delivery method locked on 1.2. is CITY_ACCOUNT' })
  @IsInt()
  cityAccountLocked!: number
}

export class UnverifyUsersWithFailingEdeskUpdateResponseDto {
  @ApiProperty()
  @IsBoolean()
  dryRun!: boolean

  @ApiProperty({
    description:
      'Cognito ids of users eligible for unverification. They were unverified, unless this is a dry run.',
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  eligible!: string[]

  @ApiProperty({
    description: 'Counts over `eligible`',
    type: UnverifyUsersStatsDto,
  })
  @ValidateNested()
  @Type(() => UnverifyUsersStatsDto)
  stats!: UnverifyUsersStatsDto

  @ApiProperty({ type: [UnverifySkippedUserDto] })
  @ValidateNested({ each: true })
  @Type(() => UnverifySkippedUserDto)
  skipped!: UnverifySkippedUserDto[]

  @ApiProperty({
    description:
      'Cognito ids of users whose unverification failed and was rolled back. Look them up in the logs. Safe to retry.',
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  failed!: string[]

  @ApiPropertyOptional({
    description:
      'Database id of the last checked candidate. Pass it as `afterUserId` to continue, missing when there are no more candidates.',
  })
  @IsOptional()
  @IsUUID()
  nextAfterUserId?: string
}
