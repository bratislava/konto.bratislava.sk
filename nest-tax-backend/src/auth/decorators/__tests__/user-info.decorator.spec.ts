import { ErrorEnum } from '@bratislava/log-nest'
import { createMock } from '@golevelup/ts-vitest'
import { HttpStatus } from '@nestjs/common'
import {
  CognitoUserAccountTypesEnum,
  CognitoUserAttributesTierEnum,
} from 'openapi-clients/city-account'

import ClientsService from '../../../clients/clients.service'
import { UserInfoPipe, VERIFIED_PHYSICAL_PERSON } from '../user-info.decorator'

const AUTHORIZATION = 'Bearer token'

const forbiddenTierError = (
  tier: CognitoUserAttributesTierEnum,
  accountType: CognitoUserAccountTypesEnum,
) => ({
  status: HttpStatus.FORBIDDEN,
  errorEnum: ErrorEnum.FORBIDDEN_ERROR,
  message: 'Forbidden tier',
  console: {
    userId: 'user-id',
    externalId: 'external-id',
    tier,
    accountType,
    requirement: VERIFIED_PHYSICAL_PERSON,
  },
})

const makePipe = (user: {
  tier: CognitoUserAttributesTierEnum
  accountType: CognitoUserAccountTypesEnum
}) => {
  const clientsService = createMock<ClientsService>()
  clientsService.cityAccountApi.userControllerUpsertUser.mockResolvedValue({
    data: {
      id: 'user-id',
      externalId: 'external-id',
      birthNumber: '0101010000',
      ...user,
    },
  } as Awaited<
    ReturnType<ClientsService['cityAccountApi']['userControllerUpsertUser']>
  >)
  return new UserInfoPipe(clientsService)
}

describe('UserInfoPipe', () => {
  it.each([
    CognitoUserAttributesTierEnum.IdentityCard,
    CognitoUserAttributesTierEnum.Eid,
  ])('should return a fo user verified by %s', async (tier) => {
    const pipe = makePipe({ tier, accountType: CognitoUserAccountTypesEnum.Fo })

    const result = await pipe.transform({
      authorization: AUTHORIZATION,
      requirement: VERIFIED_PHYSICAL_PERSON,
    })

    expect(result).toEqual(
      expect.objectContaining({ id: 'user-id', birthNumber: '010101/0000' }),
    )
  })

  it.each([
    CognitoUserAttributesTierEnum.New,
    CognitoUserAttributesTierEnum.QueueIdentityCard,
    CognitoUserAttributesTierEnum.NotVerifiedIdentityCard,
  ])('should forbid a fo user with tier %s', async (tier) => {
    const pipe = makePipe({ tier, accountType: CognitoUserAccountTypesEnum.Fo })

    await expect(
      pipe.transform({
        authorization: AUTHORIZATION,
        requirement: VERIFIED_PHYSICAL_PERSON,
      }),
    ).rejects.toThrowEqualLogNestError(
      forbiddenTierError(tier, CognitoUserAccountTypesEnum.Fo),
    )
  })

  it.each([CognitoUserAccountTypesEnum.Po, CognitoUserAccountTypesEnum.FoP])(
    'should forbid a verified %s account, it must not see the personal taxes of its representative',
    async (accountType) => {
      const pipe = makePipe({
        tier: CognitoUserAttributesTierEnum.Eid,
        accountType,
      })

      await expect(
        pipe.transform({
          authorization: AUTHORIZATION,
          requirement: VERIFIED_PHYSICAL_PERSON,
        }),
      ).rejects.toThrowEqualLogNestError(
        forbiddenTierError(CognitoUserAttributesTierEnum.Eid, accountType),
      )
    },
  )
})
