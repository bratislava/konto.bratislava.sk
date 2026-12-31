import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator'

import { IsBirthNumber, IsIco } from '../../utils/decorators/validation.decorators'

export class RequestBodyValidateEdeskForUserIdsDto {
  @ApiPropertyOptional({
    description: 'How many records to skip',
    example: 0,
  })
  @IsNumber()
  @IsOptional()
  offset?: number
}

export class ManuallyVerifyUserRequestDto {
  @ApiProperty({
    description: 'userBirthNumber',
    default: '8808080000',
  })
  @IsNotEmpty()
  @IsBirthNumber({
    message: 'Text must be birthnumber without slash (9 or 10 characters) and Only numbers ',
  })
  birthNumber!: string

  @ApiPropertyOptional({
    description: 'Ifo of the user',
    example: '123456987',
  })
  @IsOptional()
  @IsString()
  ifo?: string

  @ApiPropertyOptional({
    description: 'ico',
    example: '00000000',
  })
  @IsOptional()
  @IsIco({
    message: 'Text must be Ico of length 6 to 8 character. Only numeric characters allowed.',
  })
  ico?: string
}

export class RequestValidatePhysicalEntityRfoDto {
  @ApiProperty({
    description: 'Id of the physical entity object in db',
    example: 'a86bdfb7-7134-4dc2-b49b-1bc051d3825b',
  })
  @IsUUID()
  physicalEntityId!: string
}

export class MarkDeceasedAccountRequestDto {
  @ApiProperty({
    description: 'List of birthnumbers/external IDs to mark as deceased',
    example: ['1234567890', '2345678901', '3456789012'],
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  birthNumbers: string[]
}

export const UNVERIFY_USERS_WITH_FAILING_EDESK_UPDATE_DEFAULT_LIMIT = 100
export const UNVERIFY_USERS_WITH_FAILING_EDESK_UPDATE_MAX_LIMIT = 1000
/** Same threshold as the daily `alertFailingEdeskUpdate` alert. */
export const UNVERIFY_USERS_WITH_FAILING_EDESK_UPDATE_DEFAULT_MIN_FAIL_COUNT = 7

export class UnverifyUsersWithFailingEdeskUpdateRequestDto {
  @ApiPropertyOptional({
    description:
      'When true, only reports which users would be unverified, without changing anything.',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean

  @ApiPropertyOptional({
    description: 'Maximum number of candidate users to check in this call.',
    default: UNVERIFY_USERS_WITH_FAILING_EDESK_UPDATE_DEFAULT_LIMIT,
    maximum: UNVERIFY_USERS_WITH_FAILING_EDESK_UPDATE_MAX_LIMIT,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(UNVERIFY_USERS_WITH_FAILING_EDESK_UPDATE_MAX_LIMIT)
  limit?: number

  @ApiPropertyOptional({
    description:
      'Only check candidates with a database id greater than this one. Pass `nextAfterUserId` from the previous response to continue.',
    example: 'a86bdfb7-7134-4dc2-b49b-1bc051d3825b',
  })
  @IsOptional()
  @IsUUID()
  afterUserId?: string

  @ApiPropertyOptional({
    description:
      'Only users whose linked PhysicalEntity failed the eDesk update at least this many times in a row, or was rejected by IAM.',
    default: UNVERIFY_USERS_WITH_FAILING_EDESK_UPDATE_DEFAULT_MIN_FAIL_COUNT,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  minFailCount?: number
}
