import { randomBytes } from 'node:crypto'

import { RequestAdminCreateTestingTaxNorisData } from '../../admin/dtos/requests.dto'
import { TaxAdministrator, TaxType } from '../../generated/prisma/client'
import {
  NorisCommunalWasteTaxGrouped,
  NorisRealEstateTax,
} from '../../noris/types/noris.types'
import { convertCurrencyToInt } from '../../noris/utils/mapping.helper'

const REAL_ESTATE_INSTALLMENT_COUNT = 3
const COMMUNAL_WASTE_INSTALLMENT_COUNT = 4

const formatNorisAmount = (cents: number): string =>
  (cents / 100).toFixed(2).replace('.', ',')

const createInstallmentFields = (
  total: number,
  installmentCount: number,
  singleInstallment: boolean,
) => {
  if (singleInstallment) {
    return {
      SPL1: formatNorisAmount(total),
      SPL4_1: '',
      SPL4_2: '',
      SPL4_3: '',
      SPL4_4: '',
    }
  }

  const amounts: number[] = []
  let remaining = total
  for (let left = installmentCount; left > 0; left -= 1) {
    const amount = Math.round(remaining / left)
    amounts.push(amount)
    remaining -= amount
  }
  const [spl1 = '', spl2 = '', spl3 = '', spl4 = ''] =
    amounts.map(formatNorisAmount)

  return {
    SPL1: '',
    SPL4_1: spl1,
    SPL4_2: spl2,
    SPL4_3: spl3,
    SPL4_4: spl4,
  }
}

/**
 * Creates a mock Noris tax record for testing purposes based on user input
 */
export const createTestingRealEstateTaxMock = (
  norisData: RequestAdminCreateTestingTaxNorisData,
  taxAdministrator: TaxAdministrator,
  year: number,
): NorisRealEstateTax => {
  const singleInstallment = norisData.singleInstallment ?? false
  const total = convertCurrencyToInt(norisData.taxTotal)
  return {
    datum_spl1: new Date(`${year}-07-19T00:00:00.000Z`),
    datum_spl2: singleInstallment
      ? null
      : new Date(`${year}-09-01T00:00:00.000Z`),
    datum_spl3: singleInstallment
      ? null
      : new Date(`${year}-11-01T00:00:00.000Z`),
    datum_spl4: null,
    ICO_RC: norisData.fakeBirthNumber,
    subjekt_nazev: norisData.nameSurname,
    dan_spolu: norisData.taxTotal,
    datum_platnosti: norisData.dateTaxRuling,
    stav_dokladu: norisData.isCancelled ? 'S' : 'Z',

    // payment data
    variabilny_symbol: norisData.variableSymbol,
    uhrazeno: norisData.alreadyPaid,
    datum_posledni_platby: norisData.alreadyPaid > 0 ? new Date() : null,
    // existing tax administrator data to not overwrite
    vyb_email: taxAdministrator.email,
    vyb_id: taxAdministrator.id,
    vyb_nazov: taxAdministrator.name,
    vyb_telefon_prace: taxAdministrator.phoneNumber,
    cislo_konania: randomBytes(4).toString('hex'),

    // mock values for testing
    subjekt_refer: '123456789',
    dan_pozemky: '0',
    dan_stavby_SPOLU: '0',
    ulica_tb_cislo: 'test ulica cislo',
    psc_ref_tb: 'test psc',
    obec_nazev_tb: 'test obec',

    // splátky (installments) data
    ...createInstallmentFields(
      total,
      REAL_ESTATE_INSTALLMENT_COUNT,
      singleInstallment,
    ),

    // tax detail fields - mock only
    det_zaklad_dane_byt: '100,50',
    det_dan_byty_byt: '10,50',
    det_zaklad_dane_nebyt: '200,75',
    det_dan_byty_nebyt: '20,75',
    det_pozemky_ZAKLAD_A: '300,25',
    det_pozemky_DAN_A: '30,25',
    det_pozemky_VYMERA_A: '50',
    det_pozemky_ZAKLAD_B: '400,75',
    det_pozemky_DAN_B: '40,75',
    det_pozemky_VYMERA_B: '60',
    det_pozemky_ZAKLAD_C: '500,25',
    det_pozemky_DAN_C: '50,25',
    det_pozemky_VYMERA_C: '70',
    det_pozemky_ZAKLAD_D: '600,25',
    det_pozemky_DAN_D: '60,25',
    det_pozemky_VYMERA_D: '80',
    det_pozemky_ZAKLAD_E: '700,25',
    det_pozemky_DAN_E: '70,25',
    det_pozemky_VYMERA_E: '90',
    det_pozemky_ZAKLAD_F: '800,25',
    det_pozemky_DAN_F: '80,25',
    det_pozemky_VYMERA_F: '100',
    det_pozemky_ZAKLAD_G: '900,25',
    det_pozemky_DAN_G: '90,25',
    det_pozemky_VYMERA_G: '110',
    det_pozemky_ZAKLAD_H: '1000,25',
    det_pozemky_DAN_H: '100,25',
    det_pozemky_VYMERA_H: '120',
    det_stavba_ZAKLAD_A: '600,25',
    det_stavba_DAN_A: '60,25',
    det_stavba_ZAKLAD_B: '700,75',
    det_stavba_DAN_B: '70,75',
    det_stavba_ZAKLAD_C: '800,75',
    det_stavba_DAN_C: '80,75',
    det_stavba_ZAKLAD_D: '900,75',
    det_stavba_DAN_D: '90,75',
    det_stavba_ZAKLAD_E: '1000,75',
    det_stavba_DAN_E: '100,75',
    det_stavba_ZAKLAD_F: '1100,75',
    det_stavba_DAN_F: '110,75',
    det_stavba_ZAKLAD_G: '1200,75',
    det_stavba_DAN_G: '120,75',
    det_stavba_ZAKLAD_jH: '1300,75',
    det_stavba_DAN_jH: '130,75',
    det_stavba_ZAKLAD_jI: '1400,75',
    det_stavba_DAN_jI: '140,75',
    det_stavba_ZAKLAD_H: '1500,75',
    det_stavba_DAN_H: '150,75',

    // additional required fields
    cislo_subjektu: 123_456,
    datum_realizacie: new Date(),
    dan_byty: norisData.taxTotal,

    forma_uhrady: 'P',
  }
}

export const createTestingCommunalWasteTaxMock = (
  norisData: RequestAdminCreateTestingTaxNorisData,
  taxAdministrator: TaxAdministrator,
  year: number,
): NorisCommunalWasteTaxGrouped => {
  const singleInstallment = norisData.singleInstallment ?? false
  const total = convertCurrencyToInt(norisData.taxTotal)

  return {
    datum_spl1: new Date(`${year}-04-11T00:00:00.000Z`),
    datum_spl2: singleInstallment
      ? null
      : new Date(`${year}-05-31T00:00:00.000Z`),
    datum_spl3: singleInstallment
      ? null
      : new Date(`${year}-08-31T00:00:00.000Z`),
    datum_spl4: singleInstallment
      ? null
      : new Date(`${year}-10-31T00:00:00.000Z`),
    stav_dokladu: norisData.isCancelled ? 'S' : 'Z',
    type: TaxType.KO,
    // base identification
    ICO_RC: norisData.fakeBirthNumber,
    subjekt_nazev: norisData.nameSurname,
    dan_spolu: norisData.taxTotal,
    datum_platnosti: norisData.dateTaxRuling,

    // payment data
    variabilny_symbol: norisData.variableSymbol,
    uhrazeno: norisData.alreadyPaid,
    datum_posledni_platby: norisData.alreadyPaid > 0 ? new Date() : null,

    // existing tax administrator data to not overwrite
    vyb_email: taxAdministrator.email,
    vyb_id: taxAdministrator.id,
    vyb_nazov: taxAdministrator.name,
    vyb_telefon_prace: taxAdministrator.phoneNumber,

    // generated case number
    cislo_konania: randomBytes(4).toString('hex'),

    // additional required fields from base schema (mock values)
    subjekt_refer: '123456789',
    ulica_tb_cislo: 'test ulica cislo',
    psc_ref_tb: 'test psc',
    obec_nazev_tb: 'test obec',
    cislo_subjektu: 123_456,
    datum_realizacie: new Date(),

    // splátky (installments) data
    ...createInstallmentFields(
      total,
      COMMUNAL_WASTE_INSTALLMENT_COUNT,
      singleInstallment,
    ),

    forma_uhrady: 'I',

    // communal waste specific fields (mock but type-correct)
    addresses: [
      {
        addressDetail: {
          street: 'Testovacia ulica',
          orientationNumber: '10A',
        },
        containers: [
          {
            objem_nadoby: 120, // liters
            pocet_nadob: 1,
            pocet_odvozov: 52,
            sadzba: 0.5,
            poplatok: total / 100,
            druh_nadoby: 'KLASICKA_NADOBA',
          },
        ],
      },
    ],
  }
}
