import {
  generateTaxPdf,
  GenerateTaxPdfPayload,
} from '@konto-shared/forms/tax-form/generateTaxPdf'

export default async function worker(
  payload: GenerateTaxPdfPayload,
): Promise<string> {
  return generateTaxPdf(payload)
}
