import { setTimeout } from 'node:timers/promises'

import {
  ErrorEnum,
  ErrorFactoryService,
  LineLoggerService,
} from '@bratislava/log-nest'
import { Nack, RabbitRPC } from '@golevelup/nestjs-rabbitmq'
import { MailgunTemplateEnum } from '@konto-shared/forms/definitions/emailFormTypes'
import {
  FormDefinitionSlovenskoSk,
  FormDefinitionSlovenskoSkGeneric,
  FormDefinitionType,
  isSlovenskoSkGenericFormDefinition,
} from '@konto-shared/forms/definitions/formDefinitionTypes'
import { getFormDefinitionBySlug } from '@konto-shared/forms/definitions/getFormDefinitionBySlug'
import { extractFormSubjectPlain } from '@konto-shared/forms/form-utils/formDataExtractors'
import { Injectable } from '@nestjs/common'

import ConvertPdfService from '../../convert-pdf/convert-pdf.service'
import {
  FormsErrorsEnum,
  FormsErrorsResponseEnum,
} from '../../forms/forms.errors.enum'
import FormsService from '../../forms/forms.service'
import { FormError, Forms, FormState } from '../../generated/prisma/client'
import GinisService from '../../ginis/ginis.service'
import MailgunService from '../../mailer/mailgun.service'
import PrismaService from '../../prisma/prisma.service'
import RabbitmqClientService from '../../rabbitmq-client/rabbitmq-client.service'
import { RABBIT_FORM_DELIVERY } from '../../utils/constants'
import alertReporting from '../../utils/constants/error.alerts'
import rabbitmqRequeueDelay from '../../utils/handlers/rabbitmq.handlers'
import {
  RabbitPayloadDto,
  RabbitPayloadUserDataDto,
} from '../dtos/form-delivery-consumer.dto'
import {
  FormDeliveryConsumerErrorsEnum,
  FormDeliveryConsumerErrorsResponseEnum,
} from '../errors/form-delivery-consumer.errors.enum'
import EmailFormsService from './email-forms.service'
import WebhookService from './webhook.service'

@Injectable()
export default class FormDeliveryConsumerService {
  constructor(
    private readonly rabbitmqClientService: RabbitmqClientService,
    private readonly formsService: FormsService,
    private readonly mailgunService: MailgunService,
    private readonly emailFormsService: EmailFormsService,
    private readonly webhookService: WebhookService,
    private readonly prismaService: PrismaService,
    private readonly ginisService: GinisService,
    private readonly convertPdfService: ConvertPdfService,
    private readonly errorFactoryService: ErrorFactoryService,
    private readonly logger: LineLoggerService,
  ) {}

  async nackTrueWithWait(seconds: number): Promise<Nack> {
    await setTimeout(seconds)
    return new Nack(true)
  }

  @RabbitRPC({
    exchange: RABBIT_FORM_DELIVERY.EXCHANGE,
    routingKey: RABBIT_FORM_DELIVERY.ROUTING_KEY,
    queue: RABBIT_FORM_DELIVERY.QUEUE,
    errorHandler: (channel, msg, error) => {
      const logger = new LineLoggerService('FormDeliveryConsumerService')
      const errorFactoryService = new ErrorFactoryService({ alertReporting })

      logger.error(
        errorFactoryService.InternalServerErrorException({
          errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
          message: 'Error during FormDeliveryConsumerService handling',
          console: error instanceof Error ? error.message : undefined,
          error,
        }),
      )
      channel.reject(msg, false)
    },
  })
  public async onQueueConsumption(data: RabbitPayloadDto): Promise<Nack> {
    this.logger.debug(
      `Consuming message for formId: ${data.formId} on try: ${data.tries}`,
    )

    const form = await this.formsService.getUniqueForm(data.formId)
    if (form === null) {
      this.logger.error(
        this.errorFactoryService.BadRequestException({
          errorEnum: FormsErrorsEnum.FORM_NOT_FOUND_ERROR,
          message: FormsErrorsResponseEnum.FORM_NOT_FOUND_ERROR,
          console: { formId: data.formId },
        }),
      )
      return new Nack(false)
    }

    if (form.archived) {
      this.logger.error(
        this.errorFactoryService.BadRequestException({
          errorEnum: FormsErrorsEnum.FORM_ARCHIVED,
          message: FormsErrorsResponseEnum.FORM_ARCHIVED,
          console: { formId: data.formId },
        }),
      )
      return new Nack(false)
    }

    const formDefinition = getFormDefinitionBySlug(form.formDefinitionSlug)
    if (!formDefinition) {
      this.logger.error(
        this.errorFactoryService.InternalServerErrorException({
          errorEnum: FormsErrorsEnum.FORM_DEFINITION_NOT_FOUND,
          message: FormsErrorsResponseEnum.FORM_DEFINITION_NOT_FOUND,
          console: { formDefinitionSug: form.formDefinitionSlug },
        }),
      )
      return new Nack(false)
    }

    if (formDefinition.type === FormDefinitionType.Email) {
      const emailResult = await this.handleEmailForm(
        form,
        data.userData.email,
        data.userData.firstName,
      )
      return emailResult
    }

    if (formDefinition.type === FormDefinitionType.Webhook) {
      const webhookResult = await this.handleWebhookForm(form)
      return webhookResult
    }

    // this filters out tax forms, as they should always be sent with eID and never fall under the form-delivery-consumer queue
    if (!isSlovenskoSkGenericFormDefinition(formDefinition)) {
      this.logger.error(
        this.errorFactoryService.InternalServerErrorException({
          errorEnum: FormsErrorsEnum.FORM_DEFINITION_NOT_SUPPORTED_TYPE,
          message: FormsErrorsResponseEnum.FORM_DEFINITION_NOT_SUPPORTED_TYPE,
          console: { formId: form.id },
        }),
      )
      return new Nack(false)
    }

    const result = await this.handleSlovenskoSkGenericForm(
      form,
      data,
      formDefinition,
    )
    return result
  }

  private async sendFormSubmissionEmail(
    form: Forms,
    formDefinition: FormDefinitionSlovenskoSk,
    emailSettings: {
      template: MailgunTemplateEnum
      to: string
      firstName: string | null
    },
  ): Promise<void> {
    const { template, to, firstName } = emailSettings
    await this.mailgunService.sendEmail({
      data: {
        to,
        template,
        data: {
          formId: form.id,
          messageSubject: extractFormSubjectPlain(
            formDefinition,
            form.formDataJson,
          ),
          firstName,
          slug: form.formDefinitionSlug,
          formSentAt: form.formSentAt,
        },
      },
    })
  }

  private async handleSlovenskoSkGenericForm(
    form: Forms,
    data: RabbitPayloadDto,
    formDefinition: FormDefinitionSlovenskoSkGeneric,
  ): Promise<Nack> {
    try {
      // create a pdf image of the form, upload it to minio and at it among form files
      await this.convertPdfService.createPdfImageInFormFiles(
        data.formId,
        formDefinition,
      )

      await this.ginisService.createDocument(form, formDefinition)
    } catch (error) {
      this.logger.error(
        this.errorFactoryService.InternalServerErrorException({
          errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
          message: 'Error during slovensko.sk form handling',
          error,
        }),
      )
      if (data.tries <= 2) {
        const toEmail = data.userData.email || form.email
        if (data.tries === 2 && toEmail) {
          await this.sendFormSubmissionEmail(form, formDefinition, {
            template: MailgunTemplateEnum.GINIS_IN_PROGRESS,
            to: toEmail,
            firstName: data.userData.firstName,
          })
        }
        await this.queueDelayedForm(
          data.formId,
          data.tries,
          FormError.GINIS_SEND_ERROR,
          data.userData,
          FormState.QUEUED,
        )
        return new Nack(false)
      }
      const requeueFinal = await this.nackTrueWithWait(60_000)
      return requeueFinal
    }

    // If this throws, the flow breaks and requires manual intervention
    await this.rabbitmqClientService.publishToGinis({
      formId: data.formId,
      tries: 0,
      userData: data.userData,
    })

    const toEmail = data.userData.email || form.email
    if (toEmail) {
      await this.sendFormSubmissionEmail(form, formDefinition, {
        template: MailgunTemplateEnum.GINIS_SENT,
        to: toEmail,
        firstName: data.userData.firstName,
      })
    }
    return new Nack(false)
  }

  private async queueDelayedForm(
    formId: string,
    tries: number,
    error: FormError,
    userData: RabbitPayloadUserDataDto,
    state: FormState = FormState.QUEUED,
  ): Promise<void> {
    const newTries = tries + 1
    const delay = rabbitmqRequeueDelay(newTries)
    this.logger.debug(
      `Trying to requeue message for formId: ${formId} with delay: ${delay.toString()} for next try: ${newTries} form state: ${state} with error: ${error}`,
    )
    if (delay) {
      await this.formsService.updateForm(formId, {
        state,
        error,
      })
      await this.rabbitmqClientService.publishDelay(
        {
          formId,
          tries: newTries,
          userData,
        },
        delay,
      )
    } else {
      this.logger.error(
        this.errorFactoryService.InternalServerErrorException({
          errorEnum: FormDeliveryConsumerErrorsEnum.MAX_TRIES_REACHED,
          message: FormDeliveryConsumerErrorsResponseEnum.MAX_TRIES_REACHED,
          console: {
            formId,
            lastErrorState: error,
            nextErrorState: FormState.ERROR,
            error: FormError.RABBITMQ_MAX_TRIES,
          },
        }),
      )
      await this.formsService.updateForm(formId, {
        state: FormState.ERROR,
        error: FormError.RABBITMQ_MAX_TRIES,
      })
    }
  }

  private async handleEmailForm(
    form: Forms,
    userEmail: string | null,
    userFirstName: string | null,
  ): Promise<Nack> {
    try {
      await this.emailFormsService.sendEmailForm(
        form.id,
        userEmail,
        userFirstName,
      )
      return new Nack(false)
    } catch (error) {
      this.logger.error(
        this.errorFactoryService.InternalServerErrorException({
          errorEnum: FormDeliveryConsumerErrorsEnum.SENDING_EMAIL_FAILED,
          message: FormDeliveryConsumerErrorsResponseEnum.SENDING_EMAIL_FAILED,
          console: { formId: form.id },
          error,
        }),
      )

      await this.prismaService.forms
        .update({
          where: {
            id: form.id,
          },
          data: {
            error: FormError.EMAIL_SEND_ERROR,
          },
        })
        .catch((error_: unknown) => {
          this.logger.error(
            this.errorFactoryService.InternalServerErrorException({
              errorEnum: ErrorEnum.DATABASE_ERROR,
              message: 'Setting form error to EMAIL_SEND_ERROR failed.',
              console: { formId: form.id },
              error: error_,
            }),
          )
        })
      const requeueEmail = await this.nackTrueWithWait(20_000)
      return requeueEmail
    }
  }

  private async handleWebhookForm(form: Forms): Promise<Nack> {
    try {
      await this.webhookService.sendWebhook(form.id)
      return new Nack(false)
    } catch (error) {
      this.logger.error(
        this.errorFactoryService.InternalServerErrorException({
          errorEnum: FormDeliveryConsumerErrorsEnum.WEBHOOK_ERROR,
          message: FormDeliveryConsumerErrorsResponseEnum.WEBHOOK_ERROR,
          console: { formId: form.id },
          error,
        }),
      )

      await this.prismaService.forms
        .update({
          where: {
            id: form.id,
          },
          data: {
            error: FormError.WEBHOOK_SEND_ERROR,
          },
        })
        .catch((error_: unknown) => {
          this.logger.error(
            this.errorFactoryService.InternalServerErrorException({
              errorEnum: ErrorEnum.DATABASE_ERROR,
              message: `Setting form error to WEBHOOK_SEND_ERROR failed.`,
              console: { formId: form.id },
              error: error_,
            }),
          )
        })
      const requeueEmail = await this.nackTrueWithWait(20_000)
      return requeueEmail
    }
  }
}
