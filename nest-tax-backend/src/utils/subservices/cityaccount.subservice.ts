import { ErrorEnum, ErrorFactoryService } from '@bratislava/log-nest'
import { addSlashToBirthNumber } from '@konto-shared/utils/birth-number'
import { HttpStatus, Injectable, Logger } from '@nestjs/common'
import { isAxiosError } from 'axios'
import { ResponseUserByBirthNumberDto } from 'openapi-clients/city-account'

import ClientsService from '../../clients/clients.service'
import BaConfigService from '../../config/ba-config.service'

@Injectable()
export class CityAccountSubservice {
  private readonly logger: Logger

  constructor(
    private readonly errorFactoryService: ErrorFactoryService,
    private readonly clientsService: ClientsService,
    private readonly baConfigService: BaConfigService,
  ) {
    this.logger = new Logger('CityAccountSubservice')
  }

  /**
   * @param logContext non-PII ids (e.g. taxPayerId) attached to error logs.
   */
  async getUserDataAdmin(
    birthNumber: string,
    logContext?: Record<string, unknown>,
  ): Promise<ResponseUserByBirthNumberDto | null> {
    const birthNumberWithoutSlash = birthNumber.replace('/', '')
    try {
      const user =
        await this.clientsService.cityAccountApi.integrationControllerGetUserDataByBirthNumber(
          birthNumberWithoutSlash,
          {
            headers: {
              apiKey: this.baConfigService.cityAccountBackend.adminApiKey,
            },
          },
        )
      if (user.data.birthNumber) {
        return user.data
      }
      return null
    } catch (error) {
      if (!isAxiosError(error)) {
        this.logger.error(
          this.errorFactoryService.InternalServerErrorException({
            errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
            message: 'Failed to get user data from city account.',
            console: logContext,
            error,
          }),
        )
        return null
      }

      // The returned user data is only used for Bloomreach tracking. When city
      // account has no record for this birth number (NOT_FOUND) or rejects its
      // format (BAD_REQUEST), we simply skip tracking and return null.
      const status = error.response?.status
      if (
        status === HttpStatus.NOT_FOUND ||
        status === HttpStatus.BAD_REQUEST
      ) {
        return null
      }

      // Any other downstream failure also only affects tracking, so log it
      // (classified via fromAxiosError) without breaking callers.
      this.logger.error(
        this.errorFactoryService.fromAxiosError(error, {
          message: 'Failed to get user data from city account.',
          console: { ...logContext, status },
        }),
      )
      return null
    }
  }

  async getUserDataAdminBatch(
    birthNumbers: string[],
    logContext?: Record<string, unknown>,
  ): Promise<Partial<Record<string, ResponseUserByBirthNumberDto>>> {
    const birthNumbersWithoutSlash = birthNumbers.map((birthNumber) =>
      birthNumber.replaceAll('/', ''),
    )
    try {
      const userDataResult =
        await this.clientsService.cityAccountApi.integrationControllerGetUserDataByBirthNumbersBatch(
          { birthNumbers: birthNumbersWithoutSlash },
          {
            headers: {
              apiKey: this.baConfigService.cityAccountBackend.adminApiKey,
            },
          },
        )

      return Object.fromEntries(
        Object.entries(userDataResult.data.users).map(([birthNumber, user]) => [
          addSlashToBirthNumber(birthNumber, this.errorFactoryService, {
            externalId: user.externalId,
          }),
          user,
        ]),
      )
    } catch (error) {
      if (!isAxiosError(error)) {
        throw this.errorFactoryService.InternalServerErrorException({
          errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
          message: 'Failed to get user data batch from city account.',
          console: { ...logContext, batchSize: birthNumbers.length },
          error,
        })
      }
      throw this.errorFactoryService.fromAxiosError(error, {
        message: 'Failed to get user data batch from city account.',
        console: {
          ...logContext,
          batchSize: birthNumbers.length,
          status: error.response?.status,
        },
      })
    }
  }

  /**
   * Non-throwing variant of {@link getUserDataAdminBatch}: on any failure it
   * logs the error and resolves to an empty map instead of propagating. A city
   * account outage therefore degrades to missing data rather than a thrown
   * error.
   */
  async getUserDataAdminBatchOptional(
    birthNumbers: string[],
    logContext?: Record<string, unknown>,
  ): Promise<
    Partial<Record<string, ResponseUserByBirthNumberDto> | undefined>
  > {
    try {
      return await this.getUserDataAdminBatch(birthNumbers, logContext)
    } catch (error) {
      this.logger.error(error)
      return undefined
    }
  }

  async getNewUserBirtNumbersAdminBatch(
    since: Date,
    take?: number,
  ): Promise<{ birthNumbers: string[]; nextSince: Date }> {
    try {
      const requestResult =
        await this.clientsService.cityAccountApi.integrationControllerGetNewVerifiedUsersBirthNumbers(
          { since: since.toISOString(), take },
          {
            headers: {
              apiKey: this.baConfigService.cityAccountBackend.adminApiKey,
            },
          },
        )
      const birthNumbers = requestResult.data.birthNumbers.map((bn, index) =>
        addSlashToBirthNumber(bn, this.errorFactoryService, {
          since: since.toISOString(),
          index,
        }),
      )
      return { birthNumbers, nextSince: new Date(requestResult.data.nextSince) }
    } catch (error) {
      if (!isAxiosError(error)) {
        throw this.errorFactoryService.InternalServerErrorException({
          errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
          message:
            'Failed to get birth numbers for new verified user accounts.',
          // raw Date: toISOString() would throw here if `since` is invalid
          console: { since, take },
          error,
        })
      }
      throw this.errorFactoryService.fromAxiosError(error, {
        message: 'Failed to get birth numbers for new verified user accounts.',
        console: {
          since,
          take,
          status: error.response?.status,
        },
      })
    }
  }
}
