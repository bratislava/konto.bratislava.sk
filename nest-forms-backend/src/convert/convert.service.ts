import { Readable } from 'node:stream'

import { ErrorEnum, ErrorFactoryService } from '@bratislava/log-nest'
import {
  FormDefinition,
  FormDefinitionSlovenskoSk,
  isSlovenskoSkFormDefinition,
  isSlovenskoSkTaxFormDefinition,
} from '@konto-shared/forms/definitions/formDefinitionTypes'
import { getFormDefinitionBySlug } from '@konto-shared/forms/definitions/getFormDefinitionBySlug'
import { ClientFileInfo } from '@konto-shared/forms/form-files/fileStatus'
import { mergeClientAndServerFilesSummary } from '@konto-shared/forms/form-files/mergeClientAndServerFiles'
import {
  extractJsonFromSlovenskoSkXml,
  ExtractJsonFromSlovenskoSkXmlError,
} from '@konto-shared/forms/slovensko-sk/extractJson'
import { generateSlovenskoSkXmlObject } from '@konto-shared/forms/slovensko-sk/generateXml'
import { buildSlovenskoSkXml } from '@konto-shared/forms/slovensko-sk/xmlBuilder'
import { getFormSummary } from '@konto-shared/forms/summary/summary'
import { renderSummaryPdf } from '@konto-shared/forms/summary-pdf/renderSummaryPdf'
import { validateSummary } from '@konto-shared/forms/summary-renderer/validateSummary'
import {
  versionCompareIsContinuable,
  versionCompareRequiresConfirmationImportXml,
} from '@konto-shared/forms/versioning/version-compare'
import { Injectable, StreamableFile } from '@nestjs/common'
import type { GenericObjectType } from '@rjsf/utils' with {
  'resolution-mode': 'import',
}
import { Response } from 'express'
import { chromium } from 'playwright'

import BaConfigService from '../config/ba-config.service'
import FormValidatorRegistryService from '../form-validator-registry/form-validator-registry.service'
import {
  FormsErrorsEnum,
  FormsErrorsResponseEnum,
} from '../forms/forms.errors.enum'
import FormsService from '../forms/forms.service'
import { Forms, FormState } from '../generated/prisma/client'
import PrismaService from '../prisma/prisma.service'
import TaxService from '../tax/tax.service'
import { FormWithFiles } from '../utils/types/prisma'
import { patchConvertServiceTaxFormDefinition } from './convert.helper'
import {
  ConvertToPdfRequestDto,
  JsonToXmlV2RequestDto,
  XmlToJsonRequestDto,
  XmlToJsonResponseDto,
} from './dtos/form.dto'
import { extractJsonErrorMapping } from './errors/convert.errors.dto'
import {
  ConvertErrorsEnum,
  ConvertErrorsResponseEnum,
} from './errors/convert.errors.enum'

@Injectable()
export default class ConvertService {
  private readonly versioningEnabled: boolean

  constructor(
    private readonly taxService: TaxService,
    private readonly errorFactoryService: ErrorFactoryService,
    private readonly formsService: FormsService,
    private readonly prismaService: PrismaService,
    private readonly formValidatorRegistryService: FormValidatorRegistryService,
    private readonly baConfigService: BaConfigService,
  ) {
    this.versioningEnabled = this.baConfigService.featureToggles.versioning
  }

  private async convertJsonToXmlObject(
    form: Forms,
    formDefinition: FormDefinitionSlovenskoSk,
    formDataJson: PrismaJson.FormDataJson,
  ): Promise<GenericObjectType> {
    // Find a better way how to get the form with files
    const formWithFiles = (await this.prismaService.forms.findUnique({
      where: {
        id: form.id,
      },
      include: {
        files: true,
      },
    })) as FormWithFiles

    const formDefinitionPatched = isSlovenskoSkTaxFormDefinition(formDefinition)
      ? patchConvertServiceTaxFormDefinition(formDefinition)
      : formDefinition

    // Forms that are not sent have their summary generated on the fly. For sent forms the summary is stored in the database.
    // Sent forms cannot contain `clientFiles` and don't render errors (it is not possible to send form with errors).
    const formSummary =
      form.state === FormState.DRAFT
        ? getFormSummary({
            formDefinition: formDefinitionPatched,
            formDataJson,
            validatorRegistry: this.formValidatorRegistryService.getRegistry(),
          })
        : form.formSummary

    if (formSummary == null) {
      throw this.errorFactoryService.UnprocessableEntityException({
        errorEnum: FormsErrorsEnum.EMPTY_FORM_SUMMARY,
        message: `convertJsonToXmlObject: ${FormsErrorsResponseEnum.EMPTY_FORM_SUMMARY}`,
      })
    }

    return generateSlovenskoSkXmlObject({
      formDefinition: formDefinitionPatched,
      formSummary,
      formId: form.id,
      jsonVersion: form.jsonVersion,
      formData: formDataJson,
      serverFiles: formWithFiles.files,
    })
  }

  /**
   * Do not use directly for user facing endpoints as this bypasses the access check in `convertJsonToXmlObjectNewGovernment`.
   *
   * TODO: Pass files to the function instead
   */
  async convertJsonToXmlObjectForForm(
    form: Forms,
    formDataJsonOverride?: PrismaJson.FormDataJson,
  ): Promise<GenericObjectType> {
    const formDefinition = getFormDefinitionBySlug(form.formDefinitionSlug)
    if (formDefinition === null) {
      throw this.errorFactoryService.NotFoundException({
        errorEnum: FormsErrorsEnum.FORM_DEFINITION_NOT_FOUND,
        message: `convertJsonToXmlForForm: ${FormsErrorsResponseEnum.FORM_DEFINITION_NOT_FOUND}`,
        console: { slug: form.formDefinitionSlug },
      })
    }
    if (!isSlovenskoSkFormDefinition(formDefinition)) {
      throw this.errorFactoryService.UnprocessableEntityException({
        errorEnum: FormsErrorsEnum.FORM_DEFINITION_NOT_SUPPORTED_TYPE,
        message: `convertJsonToXmlForForm: ${FormsErrorsResponseEnum.FORM_DEFINITION_NOT_SUPPORTED_TYPE}`,
        console: {
          formDefinitionType: formDefinition.type,
          slug: form.formDefinitionSlug,
        },
      })
    }
    const formDataJson = formDataJsonOverride ?? form.formDataJson

    if (formDataJson == null) {
      throw this.errorFactoryService.UnprocessableEntityException({
        errorEnum: FormsErrorsEnum.EMPTY_FORM_DATA,
        message: `convertJsonToXmlForForm: ${FormsErrorsResponseEnum.EMPTY_FORM_DATA}`,
      })
    }

    return this.convertJsonToXmlObject(form, formDefinition, formDataJson)
  }

  async convertJsonToXmlV2(
    formId: string,
    data: JsonToXmlV2RequestDto,
  ): Promise<string> {
    const form = await this.formsService.getUniqueForm(formId)

    if (!form) {
      throw this.errorFactoryService.NotFoundException({
        errorEnum: FormsErrorsEnum.FORM_NOT_FOUND_ERROR,
        message: FormsErrorsResponseEnum.FORM_NOT_FOUND_ERROR,
      })
    }

    const xmlObject = await this.convertJsonToXmlObjectForForm(
      form,
      data.jsonData,
    )
    return buildSlovenskoSkXml(xmlObject, { headless: false, pretty: true })
  }

  async convertXmlToJson(
    formId: string,
    data: XmlToJsonRequestDto,
  ): Promise<XmlToJsonResponseDto> {
    const form = await this.formsService.getUniqueForm(formId)

    if (!form) {
      throw this.errorFactoryService.NotFoundException({
        errorEnum: FormsErrorsEnum.FORM_NOT_FOUND_ERROR,
        message: FormsErrorsResponseEnum.FORM_NOT_FOUND_ERROR,
      })
    }

    const formDefinition = getFormDefinitionBySlug(form.formDefinitionSlug)
    if (!formDefinition) {
      throw this.errorFactoryService.NotFoundException({
        errorEnum: FormsErrorsEnum.FORM_DEFINITION_NOT_FOUND,
        message: `${FormsErrorsResponseEnum.FORM_DEFINITION_NOT_FOUND} ${form.formDefinitionSlug}`,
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

    let extractJsonResult: {
      formDataJson: GenericObjectType
      jsonVersion: string
    }
    try {
      extractJsonResult = await extractJsonFromSlovenskoSkXml(
        isSlovenskoSkTaxFormDefinition(formDefinition)
          ? patchConvertServiceTaxFormDefinition(formDefinition)
          : formDefinition,
        data.xmlForm,
      )
    } catch (error) {
      if (error instanceof ExtractJsonFromSlovenskoSkXmlError) {
        const { error: errorEnum, message: errorMessage } =
          extractJsonErrorMapping[error.type]
        throw this.errorFactoryService.BadRequestException({
          errorEnum,
          message: errorMessage,
        })
      }
      throw this.errorFactoryService.InternalServerErrorException({
        errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
        message: 'Unexpected error during XML to JSON conversion',
        error,
      })
    }

    if (
      this.versioningEnabled &&
      !versionCompareIsContinuable({
        currentVersion: extractJsonResult.jsonVersion,
        latestVersion: formDefinition.jsonVersion,
      })
    ) {
      throw this.errorFactoryService.UnprocessableEntityException({
        errorEnum: ConvertErrorsEnum.INCOMPATIBLE_JSON_VERSION,
        message: ConvertErrorsResponseEnum.INCOMPATIBLE_JSON_VERSION,
      })
    }
    return {
      formDataJson: extractJsonResult.formDataJson,
      requiresVersionConfirmation: this.versioningEnabled
        ? versionCompareRequiresConfirmationImportXml({
            currentVersion: extractJsonResult.jsonVersion,
            latestVersion: formDefinition.jsonVersion,
          })
        : false,
    }
  }

  private async generateTaxPdf(
    formDataJson: PrismaJson.FormDataJson,
    formId: string,
  ): Promise<Readable> {
    try {
      const base64Pdf = await this.taxService.getFilledInPdfBase64(
        formDataJson,
        formId,
      )

      const buffer = Buffer.from(base64Pdf, 'base64')
      return Readable.from(buffer)
    } catch (error) {
      throw this.errorFactoryService.InternalServerErrorException({
        errorEnum: ErrorEnum.INTERNAL_SERVER_ERROR,
        message: 'There was an error during generating pdf.',
        error,
      })
    }
  }

  public async generatePdf(
    jsonForm: PrismaJson.FormDataJson,
    formId: string,
    formDefinition: FormDefinition,
    clientFiles?: ClientFileInfo[],
    /**
     * If true, the summary PDF instead of government sheet will be generated for tax form.
     */
    forceSummaryPdfForTaxForm?: boolean,
  ): Promise<Readable> {
    const form = await this.prismaService.forms.findUnique({
      where: {
        id: formId,
      },
      include: {
        files: true,
      },
    })
    if (form === null) {
      throw this.errorFactoryService.NotFoundException({
        errorEnum: FormsErrorsEnum.FORM_NOT_FOUND_ERROR,
        message: FormsErrorsResponseEnum.FORM_NOT_FOUND_ERROR,
      })
    }

    if (
      isSlovenskoSkTaxFormDefinition(formDefinition) &&
      !forceSummaryPdfForTaxForm
    ) {
      return this.generateTaxPdf(jsonForm, formId)
    }

    const launchBrowser = async () =>
      chromium.launch({
        executablePath:
          this.baConfigService.pdfGenerator.chromiumExecutablePath,
      })

    let pdfBuffer: Buffer
    try {
      // Forms that are not sent have their summary generated on the fly. For sent forms the summary is stored in the database.
      // Sent forms cannot contain `clientFiles` and don't render errors (it is not possible to send form with errors).
      if (form.state === FormState.DRAFT) {
        const formSummary = getFormSummary({
          formDefinition,
          formDataJson: jsonForm,
          validatorRegistry: this.formValidatorRegistryService.getRegistry(),
        })
        const fileInfos = mergeClientAndServerFilesSummary(
          clientFiles,
          form.files,
        )
        const { validationData } = validateSummary({
          schema: formDefinition.schema,
          formData: jsonForm,
          fileInfos,
          validatorRegistry: this.formValidatorRegistryService.getRegistry(),
        })
        pdfBuffer = await renderSummaryPdf({
          formSummary,
          validationData,
          launchBrowser,
          clientFiles,
          serverFiles: form.files,
        })
      } else {
        if (form.formSummary == null) {
          throw this.errorFactoryService.UnprocessableEntityException({
            errorEnum: FormsErrorsEnum.EMPTY_FORM_SUMMARY,
            message: FormsErrorsResponseEnum.EMPTY_FORM_SUMMARY,
          })
        }

        pdfBuffer = await renderSummaryPdf({
          formSummary: form.formSummary,
          validationData: null,
          launchBrowser,
          serverFiles: form.files,
        })
      }
    } catch (error) {
      throw this.errorFactoryService.InternalServerErrorException({
        errorEnum: ConvertErrorsEnum.PDF_GENERATION_FAILED,
        message: ConvertErrorsResponseEnum.PDF_GENERATION_FAILED,
        error,
      })
    }

    return Readable.from(pdfBuffer)
  }

  async convertToPdf(
    formId: string,
    data: ConvertToPdfRequestDto,
    res: Response,
  ): Promise<StreamableFile> {
    const form = await this.formsService.getUniqueForm(formId)

    if (!form) {
      throw this.errorFactoryService.NotFoundException({
        errorEnum: FormsErrorsEnum.FORM_NOT_FOUND_ERROR,
        message: FormsErrorsResponseEnum.FORM_NOT_FOUND_ERROR,
      })
    }

    const formDefinition = getFormDefinitionBySlug(form.formDefinitionSlug)
    if (!formDefinition) {
      throw this.errorFactoryService.NotFoundException({
        errorEnum: FormsErrorsEnum.FORM_DEFINITION_NOT_FOUND,
        message: FormsErrorsResponseEnum.FORM_DEFINITION_NOT_FOUND,
        console: { slug: form.formDefinitionSlug },
      })
    }

    const formJsonData = data.jsonData ?? form.formDataJson

    if (formJsonData == null) {
      throw this.errorFactoryService.UnprocessableEntityException({
        errorEnum: FormsErrorsEnum.EMPTY_FORM_DATA,
        message: FormsErrorsResponseEnum.EMPTY_FORM_DATA,
      })
    }

    const file = await this.generatePdf(
      formJsonData,
      formId,
      formDefinition,
      data.clientFiles as ClientFileInfo[],
    )

    res.set({
      'Content-Type': 'application/pdf',
      'Access-Control-Expose-Headers': 'Content-Disposition',
      'Content-Disposition': `attachment; filename="${formDefinition.slug}.pdf"`,
    })

    return new StreamableFile(file)
  }
}
