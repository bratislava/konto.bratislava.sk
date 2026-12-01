import {
  ErrorFactoryService,
  HandleErrors,
  LineLoggerService,
} from '@bratislava/log-nest'
import { Injectable, OnApplicationBootstrap } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { isAxiosError } from 'axios'
import { formDefinitions } from 'forms-shared/definitions/formDefinitions'
import {
  FormDefinitionSlovenskoSk,
  isSlovenskoSkFormDefinition,
} from 'forms-shared/definitions/formDefinitionTypes'

import ApiJwtTokensService from '../../api-jwt-tokens/api-jwt-tokens.service'
import ClientsService from '../../clients/clients.service'
import BaConfigService from '../../config/ba-config.service'
import { ClusterEnv } from '../../config/environment-variables'
import { ValidateFormRegistrationsResultDto } from '../dtos/responses.dto'
import { NasesErrorsEnum, NasesErrorsResponseEnum } from '../nases.errors.enum'
import FormRegistrationStatusRepository from '../repositories/form-registration-status.repository'

enum FormRegistrationStatus {
  PUBLISHED = 'Publikovaný',
}

@Injectable()
export default class NasesCronService implements OnApplicationBootstrap {
  constructor(
    private readonly clientsService: ClientsService,
    private readonly apiJwtTokensService: ApiJwtTokensService,
    private readonly errorFactoryService: ErrorFactoryService,
    private readonly baConfigService: BaConfigService,
    private readonly formRegistrationStatusRepository: FormRegistrationStatusRepository,
    private readonly logger: LineLoggerService,
  ) {}

  private resolvePublishedResultKey(
    isPublished: boolean,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    isDisabled: boolean | undefined,
  ): keyof ValidateFormRegistrationsResultDto {
    if (!isPublished) {
      return 'not-published'
    }
    /**
     * TODO: slovensko.sk /eform/status returns only one property, that is "status". Even when it is disabled in slovensko.sk, it returns
     * "Publikovaný", thus we can't differ between published and active, and not active.
     *
     * https://github.com/bratislava/private-konto.bratislava.sk/issues/1680
     */
    // return isDisabled ? 'published-but-disabled' : 'valid'
    return 'valid'
  }

  /**
   * Checks the registrations right after a deploy, so sending of a new `pospVersion` is not blocked until the midnight cron.
   * Not awaited, so the app starts even if slovensko.sk is slow or unavailable (errors are handled by `@HandleErrors`).
   */
  onApplicationBootstrap(): void {
    void this.validateFormRegistrations()
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  @HandleErrors('CronError')
  async validateFormRegistrations(): Promise<ValidateFormRegistrationsResultDto> {
    const result: ValidateFormRegistrationsResultDto = {
      'not-found': [],
      'not-published': [],
      'published-but-disabled': [],
      error: [],
      valid: [],
    }

    /**
     * Add form definition to result object and optionally update its registration status in the database.
     *
     * @param key - The key in the result object to which the form definition should be added.
     * @param formDefinition - The form definition to be added.
     * @param isRegistered - Optional boolean indicating if the form is registered; if provided, updates the registration status in the database.
     * @returns A promise that resolves when the operation is complete.
     */
    const addToResult = async (
      key: keyof ValidateFormRegistrationsResultDto,
      formDefinition: FormDefinitionSlovenskoSk,
      isRegistered?: boolean,
    ) => {
      const { pospID, pospVersion, slug } = formDefinition
      result[key].push({ slug, pospID, pospVersion })

      if (isRegistered === undefined) {
        return
      }
      await this.formRegistrationStatusRepository.setStatus(
        formDefinition,
        isRegistered,
      )
    }

    await Promise.all(
      formDefinitions.map(async (formDefinition) => {
        if (!isSlovenskoSkFormDefinition(formDefinition)) {
          return
        }

        if (
          this.baConfigService.environment.clusterEnv ===
            ClusterEnv.Production &&
          formDefinition.skipProductionRegistrationCheck
        ) {
          return
        }

        const validateEformJwtToken =
          this.apiJwtTokensService.createTechnicalAccountJwtToken(
            this.baConfigService.slovenskoSk.subNasesTechnicalAccount,
            this.baConfigService.slovenskoSk.apiTokenPrivate,
          )

        const { pospID, pospVersion } = formDefinition

        try {
          const validated =
            await this.clientsService.slovenskoSkApi.apiEformStatusGet(
              pospID,
              pospVersion,
              {
                headers: {
                  Authorization: `Bearer ${validateEformJwtToken}`,
                },
              },
            )
          // TODO open an issue in slovensko.sk to make the type of status response an enum
          const isPublished =
            validated.data.status ===
            FormRegistrationStatus.PUBLISHED.toString()
          const resultKey = this.resolvePublishedResultKey(
            isPublished,
            formDefinition.isDisabled,
          )
          await addToResult(resultKey, formDefinition, isPublished)
        } catch (error) {
          if (isAxiosError(error) && error.response?.status === 404) {
            await addToResult('not-found', formDefinition, false)
          } else {
            await addToResult('error', formDefinition)
            if (isAxiosError(error)) {
              this.logger.error(
                this.errorFactoryService.fromAxiosError(error, {
                  message:
                    NasesErrorsResponseEnum.FAILED_FORM_REGISTRATION_VERIFICATION,
                }),
              )
            } else {
              this.logger.error(
                this.errorFactoryService.InternalServerErrorException({
                  errorEnum:
                    NasesErrorsEnum.FAILED_FORM_REGISTRATION_VERIFICATION,
                  message:
                    NasesErrorsResponseEnum.FAILED_FORM_REGISTRATION_VERIFICATION,
                  error,
                }),
              )
            }
          }
        }
      }),
    )

    if (
      result['not-found'].length > 0 ||
      result['not-published'].length > 0 ||
      result['published-but-disabled'].length > 0 ||
      result.error.length > 0
    ) {
      this.logger.error(
        this.errorFactoryService.InternalServerErrorException({
          errorEnum: NasesErrorsEnum.FORM_DEFINITION_NOT_IN_SLOVENSKO_SK,
          message: NasesErrorsResponseEnum.FORM_DEFINITION_NOT_IN_SLOVENSKO_SK,
          console: { validationResult: result },
        }),
      )
    } else {
      this.logger.log(
        `All ${result.valid.length} Slovensko.sk form registrations are valid. Valid forms: ${JSON.stringify(result.valid)}`,
      )
    }

    return result
  }
}
