import 'yet-another-react-lightbox/styles.css'

import { Button } from '@bratislava/component-library'
import type { FormImagePreviewName } from '@konto-shared/forms/form-previews/formImagePreview'
import { useTranslation } from 'next-i18next/pages'
import { useId } from 'react'
import Lightbox, { GenericSlide } from 'yet-another-react-lightbox'
import { Zoom } from 'yet-another-react-lightbox/plugins'

import { formImagePreviews } from '@/src/components/formatting/FormMarkdown/FormImagePreview/formImagePreviews'
import Icon from '@/src/components/icon-components/Icon'

declare module 'yet-another-react-lightbox' {
  interface SvgSlide extends GenericSlide {
    type: 'svg'
    markup: string
  }

  interface SlideTypes {
    svg: SvgSlide
  }
}

const getSvgSize = (markup: string) => {
  const viewBox = /^<svg [^>]*viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(markup)
  if (!viewBox) {
    throw new Error('Form image preview is not an SVG with a view box.')
  }

  return { width: Number(viewBox[1]), height: Number(viewBox[2]) }
}

type FormImagePreviewModalProps = {
  name: FormImagePreviewName
  /** Content of the SVG file. */
  markup: string
  onClose: () => void
}

const FormImagePreviewModal = ({ name, markup, onClose }: FormImagePreviewModalProps) => {
  const { t } = useTranslation()
  const descriptionId = useId()

  const { title, description } = formImagePreviews[name]
  const dialogTitle = t('FormImagePreviewModal.title', { title })

  return (
    <Lightbox
      className="[&_.yarl\_\_container]:bg-gray-800/40"
      open
      close={onClose}
      plugins={[Zoom]}
      carousel={{ finite: true }}
      slides={[{ type: 'svg', markup }]}
      labels={{
        Lightbox: dialogTitle,
        'Photo gallery': t('FormImagePreviewModal.aria.preview'),
        '{index} of {total}': title,
        // There is always only one slide, so don't announce it as a carousel.
        Carousel: '',
        Slide: '',
      }}
      portal={{ container: { 'aria-describedby': descriptionId } }}
      render={{
        slide: ({ slide, rect }) => {
          if (slide.type !== 'svg') {
            return null
          }
          const { width, height } = getSvgSize(slide.markup)

          return (
            // The zoom plugin measures the slide by its HTML element, which can't be an SVG.
            <div className="relative shrink-0">
              <h2 className="sr-only">{dialogTitle}</h2>
              <p id={descriptionId} className="sr-only">
                {description}
              </p>
              {/* Inline, because screen readers can't read the content of an SVG in `<img>`. */}
              <div
                // The page stays white also in the high contrast mode, so its text has to stay black.
                className="**:forced-color-adjust-none [&>svg]:block"
                style={{ width: Math.min(rect.width, (rect.height / height) * width) }}
                dangerouslySetInnerHTML={{ __html: slide.markup }}
              />
            </div>
          )
        },
        buttonPrev: () => null,
        buttonNext: () => null,
        buttonZoom: () => null,
        buttonClose: () => (
          <Button
            key="close"
            variant="icon-wrapped"
            size="large"
            onPress={onClose}
            icon={<Icon name="close" className="size-6" />}
            aria-label={t('Dialog.aria.close')}
            // The background keeps the icon visible when the zoomed page is under it.
            className="bg-black/60 text-content-active-primary-inverted-default hover:text-content-active-primary-inverted-hover active:text-content-active-primary-inverted-pressed"
          />
        ),
      }}
      zoom={{ scrollToZoom: true, supports: ['svg'] }}
      controller={{ closeOnBackdropClick: true }}
    />
  )
}

export default FormImagePreviewModal
