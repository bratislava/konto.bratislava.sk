import { Typography } from '@bratislava/component-library'
import { useTranslation } from 'next-i18next/pages'

import {
  Enum_Componentblockspinnedmunicipalservice_Highlightvariant,
  MunicipalServiceListItemEntityFragment,
} from '@/src/clients/graphql-strapi/api'
import Icon from '@/src/components/icon-components/Icon'
import MLink from '@/src/components/simple-components/MLink'
import Tag from '@/src/components/simple-components/Tag'
import { isDefined } from '@/src/frontend/utils/general'
import cn from '@/src/utils/cn'
import { getLinkProps } from '@/src/utils/getLinkProps'
import { ROUTES } from '@/src/utils/routes'

export type MunicipalServiceListItemHighlight = {
  text: string
  variant: Enum_Componentblockspinnedmunicipalservice_Highlightvariant
}

type Props = {
  service: MunicipalServiceListItemEntityFragment
  /** Extra colored tag, used for pinned services */
  highlight?: MunicipalServiceListItemHighlight | null
  /** Whether to render the divider below the row, false for the last row in a group */
  hasDivider?: boolean
}

/**
 * Figma: https://www.figma.com/design/0VrrvwWs7n3T8YFzoHe92X/BK--Dizajn--DEV-?node-id=19888-24182
 */
const MunicipalServiceListItem = ({ service, highlight, hasDivider = true }: Props) => {
  const { t } = useTranslation()

  const linkProps = getLinkProps({
    label: service.title,
    url: service.href ?? ROUTES.MUNICIPAL_SERVICES_FORM(service.slug),
    municipalService: null,
  })
  const isExternal = linkProps.target === '_blank'
  const categories = service.categories.filter(isDefined)

  return (
    <li className="flex px-4 wrapper-focus-ring lg:px-6">
      <div
        className={cn('relative flex grow items-center gap-4 py-4', {
          'border-b border-border-passive-primary': hasDivider,
        })}
      >
        <div className="flex grow flex-col items-start gap-2">
          {categories.length > 0 || highlight ? (
            <div className="flex flex-wrap gap-2">
              {categories.map((category) => (
                <Tag key={category.documentId} text={category.title} size="tiny" />
              ))}

              {highlight ? (
                <Tag text={highlight.text} variant={highlight.variant} size="tiny" />
              ) : null}
            </div>
          ) : null}

          <Typography variant="h5" as="h3" className="flex items-center gap-1">
            <MLink
              href={linkProps.href}
              target={linkProps.target}
              aria-label={linkProps['aria-label']}
              analyticsProps={{ id: `Mestské služby: ${service.title}` }}
              stretched
            >
              {service.title}
            </MLink>

            {/* The information about opening in a new tab is a part of the link's aria-label, so the icon is decorative. */}
            {isExternal ? <Icon name="export" className="size-6 shrink-0" /> : null}
          </Typography>

          {service.form?.isTemporarilyDisabled ? (
            <Tag
              text={t('MunicipalServiceCard.temporarilyDisabledBadge')}
              variant="warning"
              size="tiny"
            />
          ) : null}

          <Typography variant="p-small">{service.description}</Typography>
        </div>

        <div className="flex shrink-0 p-1.5">
          <Icon name="chevron-right" className="size-5" />
        </div>
      </div>
    </li>
  )
}

export default MunicipalServiceListItem
