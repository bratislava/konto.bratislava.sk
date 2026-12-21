import { Button } from '@bratislava/component-library'
import { useTranslation } from 'next-i18next/pages'
import { ReactNode, useState } from 'react'
import { Heading } from 'react-aria-components/Heading'

import Icon from '@/src/components/icon-components/Icon'
import Dialog from '@/src/components/simple-components/Dialog'
import Modal from '@/src/components/simple-components/Modal'

type Props = {
  resultsCount: number
  children: ReactNode
}

/**
 * Mobile only: the "Filter" button opens the category facet in a full screen modal. Checking a
 * category applies immediately, the confirm button only closes the modal.
 */
const MunicipalServicesFilterModal = ({ resultsCount, children }: Props) => {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)

  return (
    <>
      <Button
        variant="outline"
        size="small"
        fullWidth
        startIcon={<Icon name="filter" />}
        onPress={() => setIsOpen(true)}
      >
        {t('MunicipalServicesPageContent.filterModal.open')}
      </Button>

      <Modal isOpen={isOpen} onOpenChange={setIsOpen} mobileFullScreen>
        <Dialog className="flex min-h-full flex-col gap-6">
          {({ close }) => (
            <>
              <Heading slot="title" className="text-size-h3-r font-semibold">
                {t('MunicipalServicesPageContent.filterModal.title')}
              </Heading>

              <div className="grow">{children}</div>

              <Button variant="solid" fullWidth onPress={close}>
                {t('MunicipalServicesPageContent.filterModal.showResults', {
                  count: resultsCount,
                })}
              </Button>
            </>
          )}
        </Dialog>
      </Modal>
    </>
  )
}

export default MunicipalServicesFilterModal
