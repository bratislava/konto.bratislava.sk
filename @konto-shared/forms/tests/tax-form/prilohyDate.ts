import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { isSlovenskoSkTaxFormDefinition } from '../../src/definitions/formDefinitionTypes'
import { getExampleFormPairs } from '../../src/example-forms/getExampleFormPairs'
import { getTaxFormPdfMapping } from '../../src/tax-form/mapping/pdf/pdf'

describe('tax PDF annex date', () => {
  const example = getExampleFormPairs({
    formDefinitionFilterFn: isSlovenskoSkTaxFormDefinition,
  }).find(({ exampleForm }) => exampleForm.name === 'priznanieKDaniZNehnutelnostiExample5')
  if (!example) {
    throw new Error('example is undefined')
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test.each([
    ['2026-12-31T22:59:59Z', '31', '12', '26'],
    ['2026-12-31T23:30:00Z', '01', '01', '27'],
    ['2026-07-14T22:30:00Z', '15', '07', '26'],
    ['2026-07-15T10:00:00Z', '15', '07', '26'],
  ])('should use the Bratislava date at %s', (now, day, month, year) => {
    vi.setSystemTime(new Date(now))
    const mapping = getTaxFormPdfMapping(example.exampleForm.formData)
    expect({
      '2_Datum1': mapping['2_Datum1'],
      '2_Datum2': mapping['2_Datum2'],
      '2_Datum4': mapping['2_Datum4'],
    }).toEqual({
      '2_Datum1': day,
      '2_Datum2': month,
      '2_Datum4': year,
    })
  })
})
