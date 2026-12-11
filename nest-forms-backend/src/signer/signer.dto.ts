import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import {
  IsBase64,
  IsBoolean,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator'

import { JSON_FORM_EXAMPLE } from '../utils/constants'
import { SignatureRejectionReason } from './evaluate-cep-verification'

export class SignerDataRequestDto {
  @IsObject()
  @ApiProperty({
    description: 'Form values in JSON',
    example: JSON_FORM_EXAMPLE,
  })
  @IsNotEmpty()
  @IsOptional()
  formDataJson!: PrismaJson.FormDataJson
}

/**
 * Response DTO for signer data. The implementation and generation of these values can be found in:
 * - @konto-shared/forms/src/signer/signerData.ts
 */
export class SignerDataResponseDto {
  @ApiProperty()
  @IsString()
  signatureId!: string

  @ApiProperty({ example: 'Vseobecna_agenda.xml' })
  @IsString()
  objectId!: string

  @ApiProperty({ example: 'Všeobecná agenda' })
  @IsString()
  objectDescription!: string

  // eslint-disable-next-line sonarjs/no-clear-text-protocols -- Swagger example only; Slovak government XML schema URIs use http:// by official specification as namespace identifiers, not network endpoints
  @ApiProperty({ example: 'http://schemas.gov.sk/form/Doc.GeneralAgenda/1.2' })
  @IsString()
  objectFormatIdentifier!: string

  @ApiProperty()
  @IsString()
  xdcXMLData!: string

  @ApiProperty({
    // eslint-disable-next-line sonarjs/no-clear-text-protocols -- Swagger example only; Slovak government XML schema URIs use http:// by official specification as namespace identifiers, not network endpoints
    example: 'http://data.gov.sk/doc/eform/Doc.GeneralAgenda/1.2',
  })
  @IsString()
  xdcIdentifier!: string

  @ApiProperty({ example: '1.2' })
  @IsString()
  xdcVersion!: string

  @ApiProperty()
  @IsString()
  xdcUsedXSD!: string

  // eslint-disable-next-line sonarjs/no-clear-text-protocols -- Swagger example only; Slovak government XML schema URIs use http:// by official specification as namespace identifiers, not network endpoints
  @ApiProperty({ example: 'http://schemas.gov.sk/form/Doc.GeneralAgenda/1.2' })
  @IsString()
  xsdReferenceURI!: string

  @ApiProperty()
  @IsString()
  xdcUsedXSLT!: string

  @ApiProperty({
    // eslint-disable-next-line sonarjs/no-clear-text-protocols -- Swagger example only; Slovak government XML schema URIs use http:// by official specification as namespace identifiers, not network endpoints
    example: 'http://schemas.gov.sk/form/Doc.GeneralAgenda/1.2/form.xslt',
  })
  @IsString()
  xslReferenceURI!: string

  @ApiProperty({ example: 'HTML' })
  @IsString()
  xslMediaDestinationTypeDescription!: string

  @ApiProperty({ example: 'sk' })
  @IsString()
  xslXSLTLanguage!: string

  @ApiProperty({ example: '' })
  @IsString()
  xslTargetEnvironment!: string

  @ApiProperty({ example: true })
  @IsBoolean()
  xdcIncludeRefs!: boolean

  @ApiProperty({
    // eslint-disable-next-line sonarjs/no-clear-text-protocols -- Swagger example only; Slovak government XML schema URIs use http:// by official specification as namespace identifiers, not network endpoints
    example: 'http://data.gov.sk/def/container/xmldatacontainer+xml/1.1',
  })
  @IsString()
  xdcNamespaceURI!: string
}

export class VerifyFormSignatureRequestDto {
  @ApiProperty({
    description:
      'Base64 encoded signed ASiC-E container, as returned by the signer.',
  })
  @IsString()
  @IsNotEmpty()
  @IsBase64()
  signatureBase64!: string
}

export class VerifyFormSignatureResponseDto {
  @ApiProperty({
    description:
      'Whether the signature can be used to send the form. `true` also when the signature was not verified (verification disabled, or only logged).',
  })
  @IsBoolean()
  accepted!: boolean

  @ApiProperty({
    description:
      'Whether the signature was actually verified by Slovensko.sk. `false` when verification is disabled.',
  })
  @IsBoolean()
  verified!: boolean

  @ApiPropertyOptional({
    description:
      'Why the signature was rejected, present when `accepted` is false.',
    enum: SignatureRejectionReason,
    enumName: 'SignatureRejectionReason',
  })
  @IsOptional()
  reason?: SignatureRejectionReason
}
