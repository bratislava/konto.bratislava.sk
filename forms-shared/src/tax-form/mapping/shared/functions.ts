import { rodnecislo } from 'rodnecislo'

import { safeArray, safeBoolean, safeString } from '../../../form-utils/safeData'
import {
  DanZBytovANebytovychPriestorov,
  DanZoStaviebJedenUcel,
  DanZoStaviebViacereUcely,
  DanZPozemkov,
  TaxFormData,
} from '../../types'
import { fixDate, parseDate } from './dates'

export const parseDateFieldDate = (date: string | any) => parseDate(date, 'YYYY-MM-DD')

const getPocet = (
  oddiel:
    | DanZPozemkov
    | DanZoStaviebJedenUcel
    | DanZoStaviebViacereUcely
    | DanZBytovANebytovychPriestorov
    | undefined,
) => {
  if (safeBoolean(oddiel?.vyplnitObject?.vyplnit) === true) {
    return safeArray(oddiel?.priznania).length
  }
  return 0
}

export function getPocty(data: TaxFormData) {
  return {
    pocetPozemkov: getPocet(data?.danZPozemkov),
    pocetStaviebJedenUcel: getPocet(data?.danZoStaviebJedenUcel),
    pocetStaviebViacereUcely: getPocet(data?.danZoStaviebViacereUcely),
    pocetBytov: getPocet(data?.danZBytovANebytovychPriestorov),
  }
}

export type ParsedRodneCislo =
  | {
      isValid: true
      firstPart: string
      secondPart: string
      value: string
    }
  | {
      isValid: false
      value: string | undefined
    }

/**
 * `rodnecislo` also accepts the Czech +20 / +70 month offsets (used since 2004),
 * which are not used in Slovak birth numbers. Valid months are 01–12 (men) and 51–62 (women).
 */
function hasValidSlovakMonth (birthNumber: string): boolean  {
  const month = Number(birthNumber.substring(2, 4))
  return (month >= 1 && month <= 12) || (month >= 51 && month <= 62)
}

export function parseRodneCislo(rodneCislo: string | undefined): ParsedRodneCislo {
  const value = safeString(rodneCislo)
  if (!value) {
    return {
      isValid: false,
      value: undefined,
    }
  }

  const rodneCisloParsed = rodnecislo(value)
  if (rodneCisloParsed.isValid() && hasValidSlovakMonth(value)) {
    const [firstPart, secondPart] = (() => {
      // `rodnecislo` accepts both the variant with slash and without
      // https://github.com/kub1x/rodnecislo?tab=readme-ov-file#regexp
      if (value.includes('/')) {
        return value.split('/') as [string, string]
      }
      return [value.slice(0, 6), value.slice(6)]
    })()

    return {
      isValid: true,
      firstPart,
      secondPart,
      value,
    }
  }

  return {
    isValid: false,
    value,
  }
}

export const parseRodneCisloOrDatumNarodenia = (
  person: { maRodneCislo?: boolean; rodneCislo?: string; datumNarodenia?: string } | undefined,
): { rodneCislo: ParsedRodneCislo; datumNarodenia: Date | undefined } => {
  if (safeBoolean(person?.maRodneCislo) === true) {
    return {
      rodneCislo: parseRodneCislo(person?.rodneCislo),
      datumNarodenia: getBirthDateFromRodneCislo(person?.rodneCislo),
    }
  }

  return {
    rodneCislo: parseRodneCislo(undefined),
    datumNarodenia: parseDateFieldDate(person?.datumNarodenia),
  }
}

export function getBirthDateFromRodneCislo(rodneCislo: string | undefined) {
  if (typeof rodneCislo !== 'string') {
    return
  }

  const rodneCisloParsed = rodnecislo(rodneCislo)
  if (rodneCisloParsed.isValid()) {
    return fixDate(rodneCisloParsed.birthDate())
  }
}
