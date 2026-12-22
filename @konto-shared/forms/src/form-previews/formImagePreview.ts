import type { FormImagePreviewName } from './formImagePreviews'

/**
 * Markdown directive rendered as a button which opens the image. Works only in Markdown rendered
 * by `FormMarkdown` in `next`.
 */
export const formImagePreview = (name: FormImagePreviewName, label = 'Zobraziť ukážku') =>
  `:form-image-preview[${label}]{preview="${name}"}`
