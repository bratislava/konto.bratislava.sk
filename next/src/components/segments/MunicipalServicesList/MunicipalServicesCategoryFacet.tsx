import { Button, Typography } from '@bratislava/component-library'
import { useTranslation } from 'next-i18next/pages'
import { useId } from 'react'

import { MunicipalServiceCategoryEntityFragment } from '@/src/clients/graphql-strapi/api'
import Checkbox from '@/src/components/fields/Checkbox'
import CheckboxGroup from '@/src/components/fields/CheckboxGroup'

type Props = {
  categories: MunicipalServiceCategoryEntityFragment[]
  counts: Partial<Record<string, number>>
  selectedSlugs: string[]
  onChange: (slugs: string[]) => void
}

/**
 * Figma: https://www.figma.com/design/0VrrvwWs7n3T8YFzoHe92X/BK--Dizajn--DEV-?node-id=19888-25294
 */
const MunicipalServicesCategoryFacet = ({ categories, counts, selectedSlugs, onChange }: Props) => {
  const { t } = useTranslation()
  const labelId = useId()

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex items-start gap-3">
        <Typography id={labelId} variant="p-small-bold" as="h2" className="grow">
          {t('MunicipalServicesPageContent.categoryFacet.label')}
        </Typography>

        {selectedSlugs.length > 0 ? (
          <Button variant="link" onPress={() => onChange([])}>
            {t('MunicipalServicesPageContent.categoryFacet.clear')}
          </Button>
        ) : null}
      </div>

      <div className="rounded-lg border border-border-passive-primary bg-background-passive-base px-6 py-5">
        <CheckboxGroup
          // TODO: Make label optional if aria-labelledby is provided.
          aria-labelledby={labelId}
          label=""
          displayOptionalLabel={false}
          value={selectedSlugs}
          onChange={onChange}
        >
          {categories.map((category) => (
            <Checkbox key={category.documentId} value={category.slug}>
              <span className="flex gap-2">
                <span className="grow">{category.title}</span>

                <span className="shrink-0 text-content-passive-tertiary">
                  ({counts[category.slug] ?? 0})
                </span>
              </span>
            </Checkbox>
          ))}
        </CheckboxGroup>
      </div>
    </div>
  )
}

export default MunicipalServicesCategoryFacet
