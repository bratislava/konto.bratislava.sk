import { Button, Typography } from '@bratislava/component-library'
import { useTranslation } from 'next-i18next/pages'
import { Button as RACButton } from 'react-aria-components/Button'

import { MunicipalServiceCategoryEntityFragment } from '@/src/clients/graphql-strapi/api'
import Icon from '@/src/components/icon-components/Icon'

type Props = {
  selectedCategories: MunicipalServiceCategoryEntityFragment[]
  onRemoveCategory: (slug: string) => void
  onClearAll: () => void
}

/**
 * Chips for the selected categories with a button that clears all filters.
 *
 * Figma: https://www.figma.com/design/0VrrvwWs7n3T8YFzoHe92X/BK--Dizajn--DEV-?node-id=19809-35181
 */
const MunicipalServicesActiveFilters = ({
  selectedCategories,
  onRemoveCategory,
  onClearAll,
}: Props) => {
  const { t } = useTranslation()

  return (
    <ul className="flex flex-wrap items-center gap-3">
      {selectedCategories.map((category) => (
        <li key={category.documentId}>
          <RACButton
            onPress={() => onRemoveCategory(category.slug)}
            aria-label={t('MunicipalServicesPageContent.activeFilters.remove', {
              label: category.title,
            })}
            className="flex h-10 items-center rounded-lg bg-background-passive-secondary pl-3 text-content-active-primary-default base-focus-ring"
          >
            <Typography variant="p-small" as="span" className="font-medium">
              {category.title}
            </Typography>

            <span className="p-2.5">
              <Icon name="close" className="size-5" />
            </span>
          </RACButton>
        </li>
      ))}

      <li>
        <Button
          variant="outline"
          size="small"
          onPress={onClearAll}
          endIcon={<Icon name="close-circle" />}
        >
          {t('MunicipalServicesPageContent.clearAllFilters')}
        </Button>
      </li>
    </ul>
  )
}

export default MunicipalServicesActiveFilters
