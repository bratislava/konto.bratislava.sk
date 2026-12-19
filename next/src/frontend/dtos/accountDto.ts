import type { AccountType, Tier } from '@konto-shared/utils/identity-verification'
import { FetchUserAttributesOutput } from 'aws-amplify/auth'

export interface Address {
  formatted?: string
  street_address?: string
  locality?: string
  region?: string
  postal_code?: string
  country?: string
  phone_number?: string
}

export type UserAttributes = FetchUserAttributesOutput & {
  'custom:ifo'?: string
  'custom:tier'?: Tier
  'custom:account_type'?: AccountType
  'custom:turnstile_token'?: string
  'custom:2024_tax_form_beta'?: string
  'custom:hide_phone_modal'?: string
  'custom:origin_client_id'?: string
  'custom:origin_client_name'?: string
}
