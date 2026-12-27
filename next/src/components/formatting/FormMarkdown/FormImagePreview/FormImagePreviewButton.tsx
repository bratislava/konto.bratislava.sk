import { Button } from '@bratislava/component-library'
import { getFormImagePreview } from '@konto-shared/forms/form-previews/formImagePreviews'
import { useMutation } from '@tanstack/react-query'
import dynamic from 'next/dynamic'
import { useTranslation } from 'next-i18next/pages'
import { PropsWithChildren } from 'react'

import useToast from '@/src/components/simple-components/Toast/useToast'

const importModal = () =>
  import('@/src/components/formatting/FormMarkdown/FormImagePreview/FormImagePreviewModal')

const FormImagePreviewModal = dynamic(importModal)

type FormImagePreviewButtonProps = PropsWithChildren<{ name: string }>

/** Opens an image which helps to fill in the form, e.g. shows where to find a value in a document. */
const FormImagePreviewButton = ({ name, children }: FormImagePreviewButtonProps) => {
  const { t } = useTranslation()
  const { showToast } = useToast()

  const { title, description, loadSvg, loadCss } = getFormImagePreview(name)

  // The modal opens when everything is loaded, a document added to an open one would be announced
  // as a whole by screen readers.
  const {
    data: image,
    mutate: open,
    reset: close,
  } = useMutation({
    mutationFn: async () => {
      const [svg, css] = await Promise.all([loadSvg(), loadCss(), importModal()])

      return { markup: svg.default, css: css.default }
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
        <span className="sr-only">: {title}</span>
      </Button>
      {image ? (
        <FormImagePreviewModal
          title={title}
          description={description}
          markup={image.markup}
          css={image.css}
          onClose={close}
        />
      ) : null}
    </>
  )
}

export default FormImagePreviewButton
