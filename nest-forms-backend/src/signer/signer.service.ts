import { ErrorFactoryService } from '@bratislava/log-nest'
import { isSlovenskoSkFormDefinition } from '@konto-shared/forms/definitions/formDefinitionTypes'
import { getFormDefinitionBySlug } from '@konto-shared/forms/definitions/getFormDefinitionBySlug'
import { getSignerData } from '@konto-shared/forms/signer/signerData'
import {
  validateXml,
  ValidateXmlResultError,
} from '@konto-shared/forms/slovensko-sk/validateXml'
import { Injectable, Logger } from '@nestjs/common'

import FormValidatorRegistryService from '../form-validator-registry/form-validator-registry.service'
import {
  FormsErrorsEnum,
  FormsErrorsResponseEnum,
} from '../forms/forms.errors.enum'
import FormsService from '../forms/forms.service'
import PrismaService from '../prisma/prisma.service'
import { SignerDataRequestDto, SignerDataResponseDto } from './signer.dto'
import {
  SignerErrorsEnum,
  SignerErrorsResponseEnum,
} from './signer.errors.enum'

const describeXmlError = ({ message, line, col }: ValidateXmlResultError) => ({
  line,
  col,
  element: /^Element '([^']*)'/.exec(message)?.[1],
  facet: /\[facet '(\w+)'\]/.exec(message)?.[1],
})

@Injectable()
export default class SignerService {
  private readonly logger: Logger

  constructor(
    private readonly errorFactoryService: ErrorFactoryService,
    private readonly formsService: FormsService,
    private readonly prismaService: PrismaService,
    private readonly formValidatorRegistryService: FormValidatorRegistryService,
  ) {
    this.logger = new Logger('SignerService')
  }

  private async validateXml(
    xmlData: string,
    xsd: string,
    context: { formId: string; slug: string; jsonVersion: string },
  ): Promise<void> {
    const result = await validateXml(xmlData, xsd)
    if (result.success) {
      return
    }

    throw this.errorFactoryService.BadRequestException({
      errorEnum: SignerErrorsEnum.XML_VALIDATION_ERROR,
      message: SignerErrorsResponseEnum.XML_VALIDATION_ERROR,
      console: {
        ...context,
        errorCount: result.errors?.length ?? 0,
        errors: result.errors?.map(describeXmlError),
      },
    })
  }

  async getSignerData(
    formId: string,
    data: SignerDataRequestDto,
  ): Promise<SignerDataResponseDto> {
    const form = await this.formsService.getUniqueForm(formId)
    if (!form) {
      throw this.errorFactoryService.NotFoundException({
        errorEnum: FormsErrorsEnum.FORM_NOT_FOUND_ERROR,
        message: FormsErrorsResponseEnum.FORM_NOT_FOUND_ERROR,
      })
    }

    const formDefinition = getFormDefinitionBySlug(form.formDefinitionSlug)
    if (formDefinition === null) {
      throw this.errorFactoryService.NotFoundException({
        errorEnum: FormsErrorsEnum.FORM_DEFINITION_NOT_FOUND,
        message: `getSignerData: ${FormsErrorsResponseEnum.FORM_DEFINITION_NOT_FOUND} ${form.formDefinitionSlug}`,
      })
    }
    if (!isSlovenskoSkFormDefinition(formDefinition)) {
      throw this.errorFactoryService.UnprocessableEntityException({
        errorEnum: FormsErrorsEnum.FORM_DEFINITION_NOT_SUPPORTED_TYPE,
        message: FormsErrorsResponseEnum.FORM_DEFINITION_NOT_SUPPORTED_TYPE,
        console: {
          formDefinitionType: formDefinition.type,
          slug: form.formDefinitionSlug,
        },
      })
    }

    const files = await this.prismaService.files.findMany({
      where: {
        formId: form.id,
      },
    })

    const signerData = await getSignerData({
      formDefinition,
      formId,
      formData: data.formDataJson,
      jsonVersion: form.jsonVersion,
      validatorRegistry: this.formValidatorRegistryService.getRegistry(),
      serverFiles: files,
    })

    await this.validateXml(signerData.xdcXMLData, signerData.xdcUsedXSD, {
      formId,
      slug: form.formDefinitionSlug,
      jsonVersion: form.jsonVersion,
    })

    return signerData
  }
}
