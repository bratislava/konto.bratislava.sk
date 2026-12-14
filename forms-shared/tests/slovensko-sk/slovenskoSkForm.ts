import { beforeAll, describe, expect, test } from 'vitest'

import { formDefinitions } from '../../src/definitions/formDefinitions'
import { isSlovenskoSkFormDefinition } from '../../src/definitions/formDefinitionTypes'
import { getExampleFormPairs } from '../../src/example-forms/getExampleFormPairs'
import { extractJsonFromSlovenskoSkXml } from '../../src/slovensko-sk/extractJson'
import { getFoXslt } from '../../src/slovensko-sk/file-templates/foXslt'
import { getHtmlSbXslt } from '../../src/slovensko-sk/file-templates/htmlSbXslt'
import { getSchemaXsd } from '../../src/slovensko-sk/file-templates/schemaXsd'
import { generateSlovenskoSkXmlObject } from '../../src/slovensko-sk/generateXml'
import { getSlovenskoSkMetaIdentifier } from '../../src/slovensko-sk/urls'
import { validateXml } from '../../src/slovensko-sk/validateXml'
import { buildSlovenskoSkXml } from '../../src/slovensko-sk/xmlBuilder'
import { getFormSummary } from '../../src/summary/summary'
import { renderApacheFopPdf } from '../../test-utils/apache-fop/renderApacheFopPdf'
import { screenshotTestTimeout } from '../../test-utils/consts'
import { expectPdfToMatchSnapshot } from '../../test-utils/expectPdfToMatchSnapshot'
import {
  fetchSlovenskoSkMetadata,
  findSlovenskoSkFormMetadata,
  SlovenskoSkMetadataJson,
} from '../../test-utils/fetchSlovenskoSkFormMetadata'
import { generatePageScreenshot } from '../../test-utils/generatePageScreenshot'
import { transformXmlWithXslt } from '../../test-utils/transformXmlWithXslt'
import { testValidatorRegistry } from '../../test-utils/validatorRegistry'

const mockFormId = 'f47ac10b-58cc-4372-a567-0e02b2c3d479'

describe('slovenskoSkForm', () => {
  let slovenskoSkMetadata: SlovenskoSkMetadataJson[]

  beforeAll(async () => {
    slovenskoSkMetadata = await fetchSlovenskoSkMetadata()
  }, 60000 /* The file is over 20MB and the download takes a while. */)

  formDefinitions.filter(isSlovenskoSkFormDefinition).forEach((formDefinition) => {
    describe(`${formDefinition.slug}`, () => {
      test('schema XSD should match snapshot', () => {
        const xsdString = getSchemaXsd(formDefinition)
        expect(xsdString).toMatchSnapshot()
      })

      test(`should match Slovensko.sk data`, async () => {
        // temp until the test pospid is removed, we don't want to publish this form into production forms
        if (formDefinition.pospID === 'hmba.eforms.bratislava.obec_024') return

        const metadata = findSlovenskoSkFormMetadata(slovenskoSkMetadata, formDefinition)

        expect(metadata.XSDtargetNamespace).toContain(formDefinition.pospID)
        expect(metadata.identifier).toEqual(getSlovenskoSkMetaIdentifier(formDefinition))
        expect(metadata.shortIdentifier).toEqual(formDefinition.pospID)
        expect(metadata.publisherURI).toEqual(formDefinition.publisher)
        expect(metadata.version).toEqual(formDefinition.pospVersion)

        // Change in the future when forms with limited date validity are added
        const inForceFromDate = new Date(metadata.inForceFrom)
        expect(inForceFromDate.getTime()).toBeLessThanOrEqual(new Date().getTime())
      })
    })
  })

  getExampleFormPairs({ formDefinitionFilterFn: isSlovenskoSkFormDefinition }).forEach(
    ({ formDefinition, exampleForm }) => {
      describe(`${exampleForm.name}`, () => {
        let xmlString: string
        beforeAll(async () => {
          const formSummary = getFormSummary({
            formDefinition,
            formDataJson: exampleForm.formData,
            validatorRegistry: testValidatorRegistry,
          })
          const xmlObject = await generateSlovenskoSkXmlObject({
            formDefinition,
            formId: mockFormId,
            formSummary,
            jsonVersion: formDefinition.jsonVersion,
            formData: exampleForm.formData,
            serverFiles: exampleForm.serverFiles,
          })
          xmlString = buildSlovenskoSkXml(xmlObject, { headless: false, pretty: true })
        })

        test('XML should match snapshot', async () => {
          expect(xmlString).toMatchSnapshot()
        })

        test('XML should be valid', async () => {
          const xsdString = getSchemaXsd(formDefinition)
          const validationResult = await validateXml(xmlString, xsdString)

          expect(validationResult.success).toBe(true)
        })

        test('extractJsonFromSlovenskoSkXml should extract the same JSON from XML', async () => {
          const extractedJson = await extractJsonFromSlovenskoSkXml(formDefinition, xmlString)

          expect(extractedJson).toEqual({
            jsonVersion: formDefinition.jsonVersion,
            formDataJson: exampleForm.formData,
          })
        })

        test(
          'PDF should match snapshot',
          async () => {
            const xsltString = getFoXslt(formDefinition, true)
            const pdfBuffer = await renderApacheFopPdf(xmlString, xsltString)

            await expectPdfToMatchSnapshot(pdfBuffer)
          },
          screenshotTestTimeout,
        )

        describe('summary stored before the solemn declaration was introduced', () => {
          let xmlStringWithoutDeclaration: string

          beforeAll(async () => {
            const formSummary = {
              ...getFormSummary({
                formDefinition,
                formDataJson: exampleForm.formData,
                validatorRegistry: testValidatorRegistry,
              }),
              solemnDeclaration: undefined,
            }
            const xmlObject = await generateSlovenskoSkXmlObject({
              formDefinition,
              formId: mockFormId,
              formSummary,
              jsonVersion: formDefinition.jsonVersion,
              formData: exampleForm.formData,
              serverFiles: exampleForm.serverFiles,
            })
            xmlStringWithoutDeclaration = buildSlovenskoSkXml(xmlObject, {
              headless: false,
              pretty: true,
            })
          })

          test('XML should match snapshot', async () => {
            expect(xmlStringWithoutDeclaration).toMatchSnapshot()
          })

          test('XML should be valid', async () => {
            const xsdString = getSchemaXsd(formDefinition)
            const validationResult = await validateXml(xmlStringWithoutDeclaration, xsdString)

            expect(validationResult.success).toBe(true)
          })

          test('extractJsonFromSlovenskoSkXml should extract the same JSON from XML', async () => {
            const extractedJson = await extractJsonFromSlovenskoSkXml(
              formDefinition,
              xmlStringWithoutDeclaration,
            )

            expect(extractedJson).toEqual({
              jsonVersion: formDefinition.jsonVersion,
              formDataJson: exampleForm.formData,
            })
          })

          test('PDF should not show the solemn declaration', async () => {
            const foString = await transformXmlWithXslt(
              xmlStringWithoutDeclaration,
              getFoXslt(formDefinition, true),
            )

            expect(foString).not.toContain('Čestné vyhlásenie')
          })

          describe('HTML', () => {
            let htmlString: string

            beforeAll(async () => {
              htmlString = await transformXmlWithXslt(
                xmlStringWithoutDeclaration,
                getHtmlSbXslt(formDefinition),
              )
            })

            test('should not show the solemn declaration', () => {
              expect(htmlString).not.toContain('Čestné vyhlásenie')
            })

            test(
              'should match desktop screenshot snapshot',
              async () => {
                const screenshot = await generatePageScreenshot(htmlString, 'desktop')
                expect(screenshot).toMatchImageSnapshot()
              },
              screenshotTestTimeout,
            )
          })
        })

        describe(`HTML`, () => {
          let htmlString: string

          beforeAll(async () => {
            const xsltString = getHtmlSbXslt(formDefinition)
            htmlString = await transformXmlWithXslt(xmlString, xsltString)
          })
          ;(['desktop', 'mobile'] as const).forEach((size) => {
            test(`should match ${size} screenshot snapshot`, async () => {
              const screenshot = await generatePageScreenshot(htmlString, size)
              expect(screenshot).toMatchImageSnapshot()
            })
          })
        })
      })
    },
  )
})
