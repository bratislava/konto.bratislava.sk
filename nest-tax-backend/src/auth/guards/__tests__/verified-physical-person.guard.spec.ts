import { ErrorEnum } from '@bratislava/log-nest'
import { createMock } from '@golevelup/ts-vitest'
import { ExecutionContext, HttpStatus } from '@nestjs/common'
import {
  CognitoUserAccountTypesEnum,
  CognitoUserAttributesTierEnum,
} from 'openapi-clients/city-account'

import ClientsService from '../../../clients/clients.service'
import { RequestWithBratislavaUser } from '../../../utils/global-dtos/city-account.dto'
import {
  VERIFIED_PHYSICAL_PERSON,
  VerifiedPhysicalPersonGuard,
} from '../verified-physical-person.guard'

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

const makeGuard = (user: {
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
  return new VerifiedPhysicalPersonGuard(clientsService)
}

const makeContext = () => {
  const request = {
    headers: { authorization: AUTHORIZATION },
  } as RequestWithBratislavaUser
  const context = createMock<ExecutionContext>()
  context.switchToHttp().getRequest.mockReturnValue(request)
  return { request, context }
}

describe('VerifiedPhysicalPersonGuard', () => {
  it.each([
    CognitoUserAttributesTierEnum.IdentityCard,
    CognitoUserAttributesTierEnum.Eid,
  ])(
    'should let in a fo user verified by %s and put them on the request',
    async (tier) => {
      const guard = makeGuard({
        tier,
        accountType: CognitoUserAccountTypesEnum.Fo,
      })
      const { request, context } = makeContext()

      await expect(guard.canActivate(context)).resolves.toBe(true)

      expect(request.bratislavaUser).toEqual(
        expect.objectContaining({ id: 'user-id', birthNumber: '010101/0000' }),
      )
    },
  )

  it.each([
    CognitoUserAttributesTierEnum.New,
    CognitoUserAttributesTierEnum.QueueIdentityCard,
    CognitoUserAttributesTierEnum.NotVerifiedIdentityCard,
  ])('should forbid a fo user with tier %s', async (tier) => {
    const guard = makeGuard({
      tier,
      accountType: CognitoUserAccountTypesEnum.Fo,
    })
    const { context } = makeContext()

    await expect(guard.canActivate(context)).rejects.toThrowEqualLogNestError(
      forbiddenTierError(tier, CognitoUserAccountTypesEnum.Fo),
    )
  })

  it.each([CognitoUserAccountTypesEnum.Po, CognitoUserAccountTypesEnum.FoP])(
    'should forbid a verified %s account, it must not see the personal taxes of its representative',
    async (accountType) => {
      const guard = makeGuard({
        tier: CognitoUserAttributesTierEnum.Eid,
        accountType,
      })
      const { context } = makeContext()

      await expect(guard.canActivate(context)).rejects.toThrowEqualLogNestError(
        forbiddenTierError(CognitoUserAttributesTierEnum.Eid, accountType),
      )
    },
  )
})
