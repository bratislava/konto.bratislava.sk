import { uniqBy } from 'lodash'
import { useTranslation } from 'next-i18next/pages'

import { strapiClient } from '@/src/clients/graphql-strapi'
import {
  GeneralQuery,
  MunicipalServiceListItemEntityFragment,
  PinnedMunicipalServiceFragment,
} from '@/src/clients/graphql-strapi/api'
import PageLayout from '@/src/components/layouts/PageLayout'
import { GeneralContextProvider } from '@/src/components/logic/GeneralContextProvider'
import { SsrAuthProviderHOC } from '@/src/components/logic/SsrAuthContext'
import MunicipalServicesPageContent, {
  MunicipalServicesPageContentProps,
} from '@/src/components/page-contents/MunicipalServicesPageContent/MunicipalServicesPageContent'
import SeoHead from '@/src/components/simple-components/SeoHead'
import { amplifyGetServerSideProps } from '@/src/frontend/utils/amplifyServer'
import { isDefined } from '@/src/frontend/utils/general'
import { slovakServerSideTranslations } from '@/src/frontend/utils/slovakServerSideTranslations'

type AccountMunicipalServicesPageProps = MunicipalServicesPageContentProps & {
  general: GeneralQuery
}

const collator = new Intl.Collator('sk')

const sortServicesByTitle = (services: MunicipalServiceListItemEntityFragment[]) =>
  services.toSorted((a, b) => collator.compare(a.title, b.title))

// Pins whose service was deleted have no service
const filterPinsWithService = (pins: (PinnedMunicipalServiceFragment | null)[]) =>
  pins.filter(isDefined).filter((pin) => isDefined(pin.service))

const extractAndSortCategories = (services: MunicipalServiceListItemEntityFragment[]) => {
  const categoriesWithDuplicates = services
    .flatMap((service) => service.categories)
    .filter(isDefined)
    .toSorted((a, b) => collator.compare(a.title, b.title))

  return uniqBy(categoriesWithDuplicates, (category) => category.documentId)
}

export const getServerSideProps = amplifyGetServerSideProps<AccountMunicipalServicesPageProps>(
  async () => {
    const [general, municipalServicesPageQuery] = await Promise.all([
      strapiClient.General(),
      strapiClient.MunicipalServicesPage(),
    ])
    const municipalServicesPage = municipalServicesPageQuery.municipalServicesPage

    if (!municipalServicesPage) {
      return {
        notFound: true,
      }
    }

    const services = sortServicesByTitle(municipalServicesPage.services.filter(isDefined))
    const categories = extractAndSortCategories(services)
    const pinnedServices = filterPinsWithService(municipalServicesPage.pinnedServices ?? [])
    const servicesLegalPerson = sortServicesByTitle(
      municipalServicesPage.servicesLegalPerson.filter(isDefined),
    )
    const categoriesLegalPerson = extractAndSortCategories(servicesLegalPerson)
    const pinnedServicesLegalPerson = filterPinsWithService(
      municipalServicesPage.pinnedServicesLegalPerson ?? [],
    )

    return {
      props: {
        general,
        services,
        categories,
        pinnedServices,
        servicesLegalPerson,
        categoriesLegalPerson,
        pinnedServicesLegalPerson,
        ...(await slovakServerSideTranslations()),
      },
    }
  },
)

const AccountMunicipalServicesPage = ({
  general,
  services,
  categories,
  pinnedServices,
  servicesLegalPerson,
  categoriesLegalPerson,
  pinnedServicesLegalPerson,
}: AccountMunicipalServicesPageProps) => {
  const { t } = useTranslation()

  return (
    <GeneralContextProvider general={general}>
      <>
        <SeoHead title={t('MunicipalServicesPageContent.title')} />

        <PageLayout>
          <MunicipalServicesPageContent
            services={services}
            categories={categories}
            pinnedServices={pinnedServices}
            servicesLegalPerson={servicesLegalPerson}
            categoriesLegalPerson={categoriesLegalPerson}
            pinnedServicesLegalPerson={pinnedServicesLegalPerson}
          />
        </PageLayout>
      </>
    </GeneralContextProvider>
  )
}

export default SsrAuthProviderHOC(AccountMunicipalServicesPage)
