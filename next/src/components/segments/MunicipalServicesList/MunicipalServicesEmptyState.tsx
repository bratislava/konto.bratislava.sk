import { Button, Typography } from '@bratislava/component-library'
import { Trans, useTranslation } from 'next-i18next/pages'

import Icon from '@/src/components/icon-components/Icon'

type Props = {
  search: string
  hasCategoryFilter: boolean
  onClearAll: () => void
}

type EmptyStateVariant = 'search' | 'filter' | 'searchAndFilter'

const translationTextMap = {
  search: 'MunicipalServicesPageContent.emptyState.search.text',
  filter: 'MunicipalServicesPageContent.emptyState.filter.text',
  searchAndFilter: 'MunicipalServicesPageContent.emptyState.searchAndFilter.text',
} as const satisfies Record<EmptyStateVariant, string>

const translationHintMap = {
  search: 'MunicipalServicesPageContent.emptyState.search.hint',
  filter: 'MunicipalServicesPageContent.emptyState.filter.hint',
  searchAndFilter: 'MunicipalServicesPageContent.emptyState.searchAndFilter.hint',
} as const satisfies Record<EmptyStateVariant, string>

/**
 * Shown when the search and/or category filter return no services. The copy differs for search
 * only, filter only and both.
 *
 * Figma: https://www.figma.com/design/17wbd0MDQcMW9NbXl6UPs8/DS--Component-library?node-id=27007-36154
 */
const MunicipalServicesEmptyState = ({ search, hasCategoryFilter, onClearAll }: Props) => {
  const { t } = useTranslation()

  const hasSearch = search.trim().length > 0
  const variant: EmptyStateVariant =
    hasSearch && hasCategoryFilter ? 'searchAndFilter' : hasSearch ? 'search' : 'filter'

  return (
    <div className="flex w-full flex-col items-center gap-4 rounded-lg border border-border-active-default bg-background-passive-base p-6 text-center lg:p-10">
      <span className="rounded-full bg-background-passive-primary p-4">
        <Icon name="search" />
      </span>

      <Typography variant="h4" as="h3">
        {t('MunicipalServicesPageContent.emptyState.title')}
      </Typography>

      <div>
        {/* Trans, not Markdown: the search comes from the URL (`?hladat=`), and Trans escapes
            interpolated values, so a crafted link cannot inject links or other markup. */}
        <Typography variant="p-default">
          <Trans
            i18nKey={translationTextMap[variant]}
            values={{ search: search.trim() }}
            components={{ strong: <strong className="font-semibold" /> }}
          />
        </Typography>

        <Typography variant="p-default">{t(translationHintMap[variant])}</Typography>
      </div>

      <Button variant="outline" onPress={onClearAll}>
        {t('MunicipalServicesPageContent.clearAllFilters')}
      </Button>
    </div>
  )
}

export default MunicipalServicesEmptyState
