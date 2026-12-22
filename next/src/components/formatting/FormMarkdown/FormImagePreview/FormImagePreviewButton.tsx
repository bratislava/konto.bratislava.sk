import { Button } from '@bratislava/component-library'
import type { FormImagePreviewName } from '@konto-shared/forms/form-previews/formImagePreview'
import { useMutation } from '@tanstack/react-query'
import dynamic from 'next/dynamic'
import { useTranslation } from 'next-i18next/pages'
import { PropsWithChildren } from 'react'

import { formImagePreviews } from '@/src/components/formatting/FormMarkdown/FormImagePreview/formImagePreviews'
import useToast from '@/src/components/simple-components/Toast/useToast'

const importModal = () =>
  import('@/src/components/formatting/FormMarkdown/FormImagePreview/FormImagePreviewModal')

const FormImagePreviewModal = dynamic(importModal)

type FormImagePreviewButtonProps = PropsWithChildren<{ name: string }>

const isFormImagePreviewName = (name: string): name is FormImagePreviewName =>
  Object.hasOwn(formImagePreviews, name)

/** Opens an image which helps to fill in the form, e.g. shows where to find a value in a document. */
const FormImagePreviewButton = ({ name, children }: FormImagePreviewButtonProps) => {
  const { t } = useTranslation()
  const { showToast } = useToast()

  if (!isFormImagePreviewName(name)) {
    throw new Error(`Form image preview "${name}" doesn't exist.`)
  }

  // The modal opens when everything is loaded, a document added to an open one would be announced
  // as a whole by screen readers.
  const {
    data: markup,
    mutate: open,
    reset: close,
  } = useMutation({
    mutationFn: async () => {
      const [svg] = await Promise.all([formImagePreviews[name].loadSvg(), importModal()])

      return svg.default
    },
    networkMode: 'always',
    onError: () => {
      showToast({ message: t('FormImagePreviewButton.error'), variant: 'error' })
    },
  })

  return (
    <>
      <Button variant="link" aria-haspopup="dialog" onPress={() => open()}>
        {children}
        {/* There are many buttons with the same text on a page. */}
        <span className="sr-only">: {formImagePreviews[name].title}</span>
      </Button>
      {markup ? <FormImagePreviewModal name={name} markup={markup} onClose={close} /> : null}
    </>
  )
}

export default FormImagePreviewButton
