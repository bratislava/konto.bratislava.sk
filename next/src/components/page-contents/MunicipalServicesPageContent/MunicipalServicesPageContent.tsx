import { Typography } from '@bratislava/component-library'
import { useTranslation } from 'next-i18next/pages'
import { Fragment } from 'react'

import {
  MunicipalServiceCategoryEntityFragment,
  MunicipalServiceListItemEntityFragment,
  PinnedMunicipalServiceFragment,
} from '@/src/clients/graphql-strapi/api'
import SearchField from '@/src/components/fields/SearchField'
import Markdown from '@/src/components/formatting/Markdown'
import SectionContainer from '@/src/components/layouts/SectionContainer'
import {
  filterMunicipalServices,
  getCategoryCounts,
} from '@/src/components/page-contents/MunicipalServicesPageContent/filterMunicipalServices'
import { useMunicipalServicesFilters } from '@/src/components/page-contents/MunicipalServicesPageContent/useMunicipalServicesFilters'
import MunicipalServiceRowCard from '@/src/components/segments/MunicipalServicesList/MunicipalServiceRowCard'
import MunicipalServicesActiveFilters from '@/src/components/segments/MunicipalServicesList/MunicipalServicesActiveFilters'
import MunicipalServicesCategoryFacet from '@/src/components/segments/MunicipalServicesList/MunicipalServicesCategoryFacet'
import MunicipalServicesEmptyState from '@/src/components/segments/MunicipalServicesList/MunicipalServicesEmptyState'
import MunicipalServicesFilterModal from '@/src/components/segments/MunicipalServicesList/MunicipalServicesFilterModal'
import MunicipalServicesRowGroup from '@/src/components/segments/MunicipalServicesList/MunicipalServicesRowGroup'
import PageHeader from '@/src/components/segments/PageHeader/PageHeader'
import HorizontalDivider from '@/src/components/simple-components/HorizontalDivider'
import Pagination from '@/src/components/simple-components/Pagination/Pagination'
import { useSsrAuth } from '@/src/frontend/hooks/useSsrAuth'
import { isDefined } from '@/src/frontend/utils/general'
import { ROUTES } from '@/src/utils/routes'

export type MunicipalServicesPageContentProps = {
  services: MunicipalServiceListItemEntityFragment[]
  categories: MunicipalServiceCategoryEntityFragment[]
  pinnedServices: PinnedMunicipalServiceFragment[]
  servicesLegalPerson: MunicipalServiceListItemEntityFragment[]
  categoriesLegalPerson: MunicipalServiceCategoryEntityFragment[]
  pinnedServicesLegalPerson: PinnedMunicipalServiceFragment[]
}

const SERVICES_PER_PAGE = 10

/**
 * Figma: https://www.figma.com/design/0VrrvwWs7n3T8YFzoHe92X/BK--Dizajn--DEV-?node-id=19795-23556
 */

const MunicipalServicesPageContent = ({
  services,
  categories,
  pinnedServices,
  servicesLegalPerson,
  categoriesLegalPerson,
  pinnedServicesLegalPerson,
}: MunicipalServicesPageContentProps) => {
  const { t } = useTranslation()
  const { isLegalEntity } = useSsrAuth()

  const {
    categorySlugs,
    setCategorySlugs,
    toggleCategory,
    search,
    setSearch,
    clearAll,
    currentPage,
    setCurrentPage,
  } = useMunicipalServicesFilters()

  const servicesByPersonType = isLegalEntity ? servicesLegalPerson : services
  const categoriesByPersonType = isLegalEntity ? categoriesLegalPerson : categories
  const pinsByPersonType = isLegalEntity ? pinnedServicesLegalPerson : pinnedServices

  // Ignores categories from the URL that are not available for the current person type
  const selectedCategories = categoriesByPersonType.filter((category) =>
    categorySlugs.includes(category.slug),
  )
  const selectedCategorySlugs = selectedCategories.map((category) => category.slug)

  const hasSearch = search.trim().length > 0
  const isFiltering = hasSearch || selectedCategories.length > 0

  const filteredServices = filterMunicipalServices(servicesByPersonType, {
    search,
    categorySlugs: selectedCategorySlugs,
  })
  const categoryCounts = getCategoryCounts(servicesByPersonType, search)

  const pageCount = Math.ceil(filteredServices.length / SERVICES_PER_PAGE)
  const pageStart = (currentPage - 1) * SERVICES_PER_PAGE
  const servicesOnPage = filteredServices.slice(pageStart, pageStart + SERVICES_PER_PAGE)

  const pins = pinsByPersonType.filter(
    (
      pin,
    ): pin is PinnedMunicipalServiceFragment & {
      service: MunicipalServiceListItemEntityFragment
    } => isDefined(pin.service),
  )
  const showPins = !isFiltering && pins.length > 0

  const facet = (
    <MunicipalServicesCategoryFacet
      categories={categoriesByPersonType}
      counts={categoryCounts}
      selectedSlugs={selectedCategorySlugs}
      onChange={setCategorySlugs}
    />
  )

  return (
    <>
      <PageHeader title={t('MunicipalServicesPageContent.title')} />

      <SectionContainer className="w-full py-6 lg:py-8">
        <div className="flex flex-col gap-4 lg:gap-8">
          <div className="flex flex-col gap-4">
            <SearchField
              // TODO: Make label optional if aria-label is provided.
              aria-label={t('MunicipalServicesPageContent.search.ariaLabel')}
              label=""
              displayOptionalLabel={false}
              placeholder={t('MunicipalServicesPageContent.search.placeholder')}
              value={search}
              onChange={setSearch}
            />

            <div className="lg:hidden">
              <MunicipalServicesFilterModal resultsCount={filteredServices.length}>
                {facet}
              </MunicipalServicesFilterModal>
            </div>
          </div>

          <div className="flex items-start gap-8">
            <aside className="w-96 shrink-0 max-lg:hidden">{facet}</aside>

            <div className="flex min-w-0 grow flex-col gap-10">
              <div className="flex flex-col gap-8 lg:gap-10">
                {showPins ? (
                  <section className="flex flex-col gap-3">
                    <Typography variant="h4" as="h2">
                      {t('MunicipalServicesPageContent.pinnedServices')}
                    </Typography>

                    <MunicipalServicesRowGroup>
                      {pins.map((pin, index) => (
                        <Fragment key={pin.id}>
                          {index > 0 && <HorizontalDivider asListItem />}

                          <MunicipalServiceRowCard
                            service={pin.service}
                            highlight={
                              pin.highlightText
                                ? { text: pin.highlightText, variant: pin.highlightVariant }
                                : null
                            }
                          />
                        </Fragment>
                      ))}
                    </MunicipalServicesRowGroup>
                  </section>
                ) : null}

                <section className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <Typography variant="h4" as="h2">
                      {isFiltering
                        ? t('MunicipalServicesPageContent.foundServices')
                        : t('MunicipalServicesPageContent.allServices')}
                    </Typography>

                    {isFiltering ? null : (
                      <Typography variant="p-small" aria-live="polite">
                        {t('MunicipalServicesPageContent.pageRange', {
                          from: Math.min(pageStart + 1, filteredServices.length),
                          to: pageStart + servicesOnPage.length,
                          total: filteredServices.length,
                        })}
                      </Typography>
                    )}
                  </div>

                  {isFiltering ? (
                    <div className="flex flex-col gap-4">
                      <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
                        {selectedCategories.length > 0 ? (
                          <Typography variant="p-small-bold" as="h3">
                            {t('MunicipalServicesPageContent.activeFilters.title')}
                          </Typography>
                        ) : null}

                        <Typography variant="p-small" aria-live="polite" className="ml-auto">
                          {t('MunicipalServicesPageContent.resultsCount', {
                            count: filteredServices.length,
                            total: servicesByPersonType.length,
                          })}
                        </Typography>
                      </div>

                      {selectedCategories.length > 0 ? (
                        <MunicipalServicesActiveFilters
                          selectedCategories={selectedCategories}
                          onRemoveCategory={toggleCategory}
                          onClearAll={clearAll}
                        />
                      ) : null}
                    </div>
                  ) : null}

                  {filteredServices.length > 0 ? (
                    <MunicipalServicesRowGroup>
                      {servicesOnPage.map((service, index) => (
                        <Fragment key={service.documentId}>
                          {index > 0 && <HorizontalDivider asListItem />}

                          <MunicipalServiceRowCard service={service} />
                        </Fragment>
                      ))}
                    </MunicipalServicesRowGroup>
                  ) : (
                    <MunicipalServicesEmptyState
                      search={search}
                      hasCategoryFilter={selectedCategories.length > 0}
                      onClearAll={clearAll}
                    />
                  )}
                </section>

                {pageCount > 1 ? (
                  <Pagination
                    totalCount={pageCount}
                    currentPage={currentPage}
                    onPageChange={setCurrentPage}
                  />
                ) : null}
              </div>

              <Markdown
                variant="small"
                className="text-center"
                content={t('MunicipalServicesPageContent.notFound', { contact: ROUTES.HELP })}
              />
            </div>
          </div>
        </div>
      </SectionContainer>
    </>
  )
}

export default MunicipalServicesPageContent
