import {
  CatchDatabaseError,
  ErrorFactoryService,
  HasErrorFactoryService,
} from '@bratislava/log-nest'
import { Injectable } from '@nestjs/common'

import { LegalPerson, User } from '../../../generated/prisma/client'
import { ACTIVE_USER_FILTER, PrismaService } from '../../../prisma/prisma.service'
import { CognitoGetUserData } from '../../../utils/global-dtos/cognito.dto'
import { VerificationReturnType } from '../../types'
import { VerificationErrorsEnum } from '../../verification.errors.enum'

@Injectable()
export class VerificationDataSubservice implements HasErrorFactoryService {
  constructor(
    private prisma: PrismaService,
    public readonly errorFactoryService: ErrorFactoryService
  ) {}

  @CatchDatabaseError()
  async findUserByExternalId(externalId: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: {
        externalId,
        ...ACTIVE_USER_FILTER,
      },
    })
  }

  @CatchDatabaseError()
  async findLegalPersonByExternalId(externalId: string): Promise<LegalPerson | null> {
    return this.prisma.legalPerson.findUnique({
      where: {
        externalId,
      },
    })
  }

  @CatchDatabaseError()
  async checkAndCreateUserIfoAndBirthNumber(
    cognitoUser: CognitoGetUserData,
    ifo: string | null,
    birthNumber: string,
    oldMagproxyDatabase: number
  ): Promise<VerificationReturnType> {
    const checkUser = await this.prisma.user.findUnique({
      where: {
        birthNumber,
      },
    })
    const user = await this.findUserByExternalId(cognitoUser.idUser)

    // TODO this is a weird situation. We should look more into this.
    if (checkUser && user && checkUser.externalId !== cognitoUser.idUser) {
      await this.prisma.user.update({
        where: {
          id: user.id,
          ...ACTIVE_USER_FILTER,
        },
        data: {
          lastVerificationIdentityCard: new Date(),
          oldMagproxyDatabase: {
            increment: oldMagproxyDatabase,
          },
          birthnumberAlreadyExistsCounter: {
            increment: 1,
          },
          birthnumberAlreadyExistsLast: birthNumber,
        },
      })
      return { success: false, reason: VerificationErrorsEnum.BIRTHNUMBER_IFO_DUPLICITY }
    }

    if (checkUser && !user && checkUser.externalId !== cognitoUser.idUser) {
      await this.prisma.user.create({
        data: {
          externalId: cognitoUser.idUser,
          lastVerificationIdentityCard: new Date(),
          birthnumberAlreadyExistsCounter: 1,
          birthnumberAlreadyExistsLast: birthNumber,
          email: cognitoUser.email,
        },
      })
      return { success: false, reason: VerificationErrorsEnum.BIRTHNUMBER_IFO_DUPLICITY }
    }

    if (user) {
      await this.prisma.user.update({
        where: {
          id: user.id,
          ...ACTIVE_USER_FILTER,
        },
        data: {
          ifo,
          birthNumber,
          lastVerificationIdentityCard: new Date(),
          oldMagproxyDatabase: {
            increment: oldMagproxyDatabase,
          },
        },
      })
      return { success: true }
    }

    await this.prisma.user.create({
      data: {
        externalId: cognitoUser.idUser,
        ifo,
        lastVerificationIdentityCard: new Date(),
        birthNumber,
        email: cognitoUser.email,
      },
    })
    return { success: true }
  }

  @CatchDatabaseError()
  async checkAndCreateLegalPersonIcoAndBirthNumber(
    cognitoUser: CognitoGetUserData,
    ico: string,
    birthNumber: string
  ): Promise<VerificationReturnType> {
    const checkUser = await this.prisma.legalPerson.findUnique({
      where: {
        ico_birthNumber: {
          ico,
          birthNumber,
        },
      },
    })
    const legalPerson = await this.findLegalPersonByExternalId(cognitoUser.idUser)

    // TODO this is a weird situation. We should look more into this.
    if (checkUser && legalPerson && checkUser.externalId !== cognitoUser.idUser) {
      await this.prisma.legalPerson.update({
        where: {
          id: legalPerson.id,
        },
        data: {
          lastVerificationAttempt: new Date(),
          birthnumberIcoAlreadyExistsCounter: {
            increment: 1,
          },
          birthnumberIcoAlreadyExistsLast: `${birthNumber}-${ico}`,
        },
      })
      return {
        success: false,
        reason: VerificationErrorsEnum.BIRTHNUMBER_ICO_DUPLICITY,
      }
    }

    if (checkUser && !legalPerson && checkUser.externalId !== cognitoUser.idUser) {
      await this.prisma.legalPerson.update({
        where: {
          ico_birthNumber: {
            ico,
            birthNumber,
          },
        },
        data: {
          externalId: cognitoUser.idUser,
          email: cognitoUser.email,
          lastVerificationAttempt: new Date(),
        },
      })
      return { success: true }
    }

    if (legalPerson) {
      await this.prisma.legalPerson.update({
        where: {
          id: legalPerson.id,
        },
        data: {
          ico,
          birthNumber,
          lastVerificationAttempt: new Date(),
        },
      })
      return { success: true }
    }

    await this.prisma.legalPerson.create({
      data: {
        externalId: cognitoUser.idUser,
        ico,
        birthNumber,
        lastVerificationAttempt: new Date(),
        email: cognitoUser.email,
      },
    })
    return { success: true }
  }

  @CatchDatabaseError()
  async requeuedInVerificationIncrement(cognitoUser: CognitoGetUserData) {
    const user = await this.findUserByExternalId(cognitoUser.idUser)
    if (user) {
      return await this.prisma.user.update({
        where: {
          id: user.id,
          ...ACTIVE_USER_FILTER,
        },
        data: {
          requeuedInVerification: {
            increment: 1,
          },
        },
      })
    }
    return await this.prisma.user.create({
      data: {
        externalId: cognitoUser.idUser,
        email: cognitoUser.email,
        requeuedInVerification: 1,
      },
    })
  }

  @CatchDatabaseError()
  async createVerificationUserInQueue(cognitoUser: CognitoGetUserData) {
    const user = await this.findUserByExternalId(cognitoUser.idUser)
    if (user) {
      return await this.prisma.user.update({
        where: {
          id: user.id,
          ...ACTIVE_USER_FILTER,
        },
        data: {
          requeuedInVerification: 0,
        },
      })
    }
    return await this.prisma.user.create({
      data: {
        externalId: cognitoUser.idUser,
        email: cognitoUser.email,
        requeuedInVerification: 0,
      },
    })
  }
}
