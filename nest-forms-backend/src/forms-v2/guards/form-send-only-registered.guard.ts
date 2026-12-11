import { ErrorFactoryService } from '@bratislava/log-nest'
import { isSlovenskoSkFormDefinition } from '@konto-shared/forms/definitions/formDefinitionTypes'
import { getFormDefinitionBySlug } from '@konto-shared/forms/definitions/getFormDefinitionBySlug'
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common'
import { Request } from 'express'

import {
  FormsErrorsEnum,
  FormsErrorsResponseEnum,
} from '../../forms/forms.errors.enum'
import FormRegistrationStatusRepository from '../../nases/repositories/form-registration-status.repository'
import PrismaService from '../../prisma/prisma.service'

@Injectable()
export class FormSendOnlyRegisteredGuard implements CanActivate {
  constructor(
    private readonly formRegistrationStatusRepository: FormRegistrationStatusRepository,
    private readonly prismaService: PrismaService,
    private readonly errorFactoryService: ErrorFactoryService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>()
    const { formId } = request.params

    if (!formId || typeof formId !== 'string') {
      return false
    }

    const form = await this.prismaService.forms.findUnique({
      select: { formDefinitionSlug: true },
      where: { id: formId },
    })

    if (!form) {
      return false
    }

    const formDefinition = getFormDefinitionBySlug(form.formDefinitionSlug)

    if (!formDefinition) {
      return false
    }

    if (!isSlovenskoSkFormDefinition(formDefinition)) {
      return true
    }

    const isRegistered =
      await this.formRegistrationStatusRepository.isFormRegisteredInSlovenskoSk(
        formDefinition,
      )

    if (!isRegistered) {
      throw this.errorFactoryService.InternalServerErrorException({
        errorEnum: FormsErrorsEnum.FORM_NOT_REGISTERED_IN_SLOVENSKO_SK,
        message: FormsErrorsResponseEnum.FORM_NOT_REGISTERED_IN_SLOVENSKO_SK,
        console: `Form definition with slug ${form.formDefinitionSlug}, pospId ${formDefinition.pospID}, pospVersion ${formDefinition.pospVersion} is not registered in slovensko.sk.`,
      })
    }

    return true
  }
}
