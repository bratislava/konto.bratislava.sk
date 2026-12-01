import { ErrorFactoryService, LineLoggerService } from '@bratislava/log-nest'
import { createMock } from '@golevelup/ts-vitest'
import { HttpStatus } from '@nestjs/common'
import { Test, TestingModule } from '@nestjs/testing'
import {
  isSlovenskoSkFormDefinition,
  isSlovenskoSkTaxFormDefinition,
} from 'forms-shared/definitions/formDefinitionTypes'
import { solemnDeclaration } from 'forms-shared/definitions/formSummaryTexts'
import { getExampleFormPairs } from 'forms-shared/example-forms/getExampleFormPairs'
import { createSingleUseValidatorRegistry } from 'forms-shared/form-utils/validatorRegistry'
import { extractJsonFromSlovenskoSkXml } from 'forms-shared/slovensko-sk/extractJson'
import { getSchemaXsd } from 'forms-shared/slovensko-sk/file-templates/schemaXsd'
import { validateXml } from 'forms-shared/slovensko-sk/validateXml'
import { getFormSummary } from 'forms-shared/summary/summary'
import { Mocked } from 'vitest'

import prismaMock from '../../test/singleton'
import { createTestFormWithEmptyFiles } from '../__tests__/factories/form.factory'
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
import { patchConvertServiceTaxFormDefinition } from './convert.helper'
import ConvertService from './convert.service'

describe('ConvertService', () => {
  let service: ConvertService
  let formsService: Mocked<FormsService>
  let formValidatorRegistryService: Mocked<FormValidatorRegistryService>

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LineLoggerService,
        ConvertService,
        { provide: TaxService, useValue: createMock<TaxService>() },
        ErrorFactoryService,
        {
          provide: BaConfigService,
          useValue: {
            featureToggles: { versioning: true, fileSizeLimits: false },
          },
        },
        {
          provide: FormsService,
          useValue: createMock<FormsService>(),
        },
        { provide: PrismaService, useValue: prismaMock },
        {
          provide: FormValidatorRegistryService,
          useValue: createMock<FormValidatorRegistryService>(),
        },
      ],
    }).compile()
    service = module.get<ConvertService>(ConvertService)
    formsService = module.get(FormsService)
    formValidatorRegistryService = module.get(FormValidatorRegistryService)
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })

  describe('convertJsonToXmlV2', () => {
    const exampleFormPairs = getExampleFormPairs({
      formDefinitionFilterFn: isSlovenskoSkFormDefinition,
    })
    const validatorRegistry = createSingleUseValidatorRegistry()

    beforeEach(() => {
      formValidatorRegistryService.getRegistry.mockReturnValue(
        validatorRegistry,
      )
    })

    const exportXml = async (
      form: Forms,
      jsonData?: PrismaJson.FormDataJson,
    ) => {
      formsService.getUniqueForm.mockResolvedValue(form)
      prismaMock.forms.findUnique.mockResolvedValue(form)

      return service.convertJsonToXmlV2(form.id, { jsonData })
    }

    exampleFormPairs.forEach(({ formDefinition, exampleForm }) => {
      describe(exampleForm.name, () => {
        const xmlFormDefinition = isSlovenskoSkTaxFormDefinition(formDefinition)
          ? patchConvertServiceTaxFormDefinition(formDefinition)
          : formDefinition

        it('should export a valid XML matching the snapshot', async () => {
          const form = createTestFormWithEmptyFiles({
            formDefinitionSlug: formDefinition.slug,
            formDataJson: exampleForm.formData,
            jsonVersion: formDefinition.jsonVersion,
          })

          const xml = await exportXml(form)
          const validationResult = await validateXml(
            xml,
            getSchemaXsd(xmlFormDefinition),
          )
          expect(validationResult.success).toBe(true)
          expect(xml).toContain(
            `<SolemnDeclaration>${solemnDeclaration}</SolemnDeclaration>`,
          )
          expect(xml).toMatchSnapshot()
        })

        it('should export the jsonData from the request instead of the saved form data', async () => {
          const form = createTestFormWithEmptyFiles({
            formDefinitionSlug: formDefinition.slug,
            formDataJson: {},
            jsonVersion: formDefinition.jsonVersion,
          })

          const xml = await exportXml(form, exampleForm.formData)

          const { formDataJson } = await extractJsonFromSlovenskoSkXml(
            xmlFormDefinition,
            xml,
          )
          expect(formDataJson).toEqual(exampleForm.formData)
        })

        it('should export a sent form with its stored summary', async () => {
          const storedFormSummary = getFormSummary({
            formDefinition,
            formDataJson: exampleForm.formData,
            validatorRegistry,
          })
          const form = createTestFormWithEmptyFiles({
            state: FormState.FINISHED,
            formDefinitionSlug: formDefinition.slug,
            formDataJson: exampleForm.formData,
            formSummary: {
              ...storedFormSummary,
              summaryJson: {
                ...storedFormSummary.summaryJson,
                title: 'Stored summary title',
              },
              termsAndConditions: 'Stored terms and conditions',
              solemnDeclaration: 'Stored solemn declaration',
            },
            jsonVersion: formDefinition.jsonVersion,
          })

          const xml = await exportXml(form)

          expect(xml).toContain('<Form title="Stored summary title">')
          expect(xml).toContain(
            '<TermsAndConditions>Stored terms and conditions</TermsAndConditions>',
          )
          expect(xml).toContain(
            '<SolemnDeclaration>Stored solemn declaration</SolemnDeclaration>',
          )
          expect(xml).toMatchSnapshot()
        })

        it('should export a sent form without the solemn declaration if its stored summary has none', async () => {
          const form = createTestFormWithEmptyFiles({
            state: FormState.FINISHED,
            formDefinitionSlug: formDefinition.slug,
            formDataJson: exampleForm.formData,
            formSummary: {
              ...getFormSummary({
                formDefinition,
                formDataJson: exampleForm.formData,
                validatorRegistry,
              }),
              solemnDeclaration: undefined,
            },
            jsonVersion: formDefinition.jsonVersion,
          })

          const xml = await exportXml(form)
          const validationResult = await validateXml(
            xml,
            getSchemaXsd(xmlFormDefinition),
          )

          expect(validationResult.success).toBe(true)
          expect(xml).not.toContain('SolemnDeclaration')
          expect(xml).toMatchSnapshot()
        })
      })
    })

    it('should throw if the form does not exist', async () => {
      formsService.getUniqueForm.mockResolvedValue(null)

      await expect(
        service.convertJsonToXmlV2('non-existent-id', {}),
      ).rejects.toThrowEqualLogNestError({
        status: HttpStatus.NOT_FOUND,
        errorEnum: FormsErrorsEnum.FORM_NOT_FOUND_ERROR,
        message: FormsErrorsResponseEnum.FORM_NOT_FOUND_ERROR,
      })
    })
  })
})
