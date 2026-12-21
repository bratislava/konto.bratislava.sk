import { AccountType } from '@konto-shared/utils/identity-verification'
import { Injectable } from '@nestjs/common'

import { DeliveryMethodEnum, Prisma } from '../../generated/prisma/client'
import { ACTIVE_USER_FILTER, PrismaService } from '../../prisma/prisma.service'
import { UserOfficialCorrespondenceChannelEnum } from '../../user/dtos/gdpr.user.dto'

@Injectable()
export class UserIdentitySubservice {
  constructor(private readonly prisma: PrismaService) {}

  async getActiveDeliveryMethod(
    where: Prisma.UserWhereUniqueInput
  ): Promise<UserOfficialCorrespondenceChannelEnum | null> {
    const user = await this.prisma.user.findUnique({
      where,
      include: {
        physicalEntity: {
          select: { activeEdesk: true },
        },
      },
    })

    if (!user) {
      return null
    }

    const activeDeliveryMethod = user.physicalEntity?.activeEdesk
      ? DeliveryMethodEnum.EDESK
      : user.taxDeliveryMethod

    switch (activeDeliveryMethod) {
      case DeliveryMethodEnum.EDESK:
        return UserOfficialCorrespondenceChannelEnum.EDESK
      case DeliveryMethodEnum.CITY_ACCOUNT:
        return UserOfficialCorrespondenceChannelEnum.EMAIL
      case DeliveryMethodEnum.POSTAL:
        return UserOfficialCorrespondenceChannelEnum.POSTAL
      case null:
      default:
        return null
    }
  }

  async getVerifiedIdentifiers(
    externalId: string,
    accountType: AccountType
  ): Promise<{ birthNumber?: string; ico?: string }> {
    switch (accountType) {
      case AccountType.PHYSICAL_ENTITY: {
        const user = await this.prisma.user.findUnique({
          where: {
            externalId,
            ...ACTIVE_USER_FILTER,
          },
          select: {
            birthNumber: true,
          },
        })

        return { birthNumber: user?.birthNumber ?? undefined }
      }

      case AccountType.LEGAL_ENTITY:
      case AccountType.SELF_EMPLOYED_ENTITY: {
        const legalPerson = await this.prisma.legalPerson.findUnique({
          where: {
            externalId,
          },
          select: {
            birthNumber: true,
            ico: true,
          },
        })

        return {
          birthNumber: legalPerson?.birthNumber ?? undefined,
          ico: legalPerson?.ico ?? undefined,
        }
      }

      default:
        return {}
    }
  }
}
