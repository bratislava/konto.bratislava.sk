import { ErrorEnum, ErrorFactoryService } from '@bratislava/log-nest'
import { HttpStatus } from '@nestjs/common'
import { describe, expect, it } from 'vitest'

import { addSlashToBirthNumber } from '../src/birth-number'

const errorFactoryService = new ErrorFactoryService({
  alertReporting: [ErrorEnum.INTERNAL_SERVER_ERROR],
})

describe('addSlashToBirthNumber', () => {
  it('should add slash to birth number', () => {
    expect(addSlashToBirthNumber('1234567890', errorFactoryService)).toBe('123456/7890')
  })

  it('should not add slash to birth number that already contains it', () => {
    expect(addSlashToBirthNumber('123456/7890', errorFactoryService)).toBe('123456/7890')
  })

  it('should work on birth number with length 9', () => {
    expect(addSlashToBirthNumber('123456789', errorFactoryService)).toBe('123456/789')
  })

  it('should log the given context with an invalid birth number', () => {
    expect(() =>
      addSlashToBirthNumber('12345', errorFactoryService, { externalId: 'external-id' }),
    ).toThrowEqualLogNestError({
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
      message: 'Invalid birth number passed to addSlashToBirthNumber',
      console: { externalId: 'external-id', anonymizedBirthNumber: 'XXXXX' },
      alert: true,
    })
  })

  it.each([
    ['12345678901', 'XXXXXXXXXXX'],
    ['abcdef', 'AAAAAA'],
    ['123456/11a', 'XXXXXX/XXA'],
    ['12345611a', 'XXXXXXXXA'],
    ['123456/11', 'XXXXXX/XX'],
    ['12456/1155', 'XXXXX/XXXX'],
    ['12345611', 'XXXXXXXX'],
  ])(
    'should throw if the format is wrong (%s), logging only the anonymized birth number',
    (invalidBirthNumber, anonymizedBirthNumber) => {
      expect(() =>
        addSlashToBirthNumber(invalidBirthNumber, errorFactoryService),
      ).toThrowEqualLogNestError({
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
        message: 'Invalid birth number passed to addSlashToBirthNumber',
        console: { anonymizedBirthNumber },
        alert: true,
      })
    },
  )
})
