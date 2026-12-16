import { MunicipalServiceListItemEntityFragment } from '@/src/clients/graphql-strapi/api'
import { isDefined } from '@/src/frontend/utils/general'

/**
 * Lowercases and removes diacritics, so that e.g. "listky" matches "Lístky".
 */
const normalizeForSearch = (text: string) =>
  text
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

const matchesSearch = (service: MunicipalServiceListItemEntityFragment, search: string) => {
  const normalizedSearch = normalizeForSearch(search)
  if (!normalizedSearch) {
    return true
  }

  return [service.title, service.description, service.searchKeywords]
    .filter(isDefined)
    .some((text) => normalizeForSearch(text).includes(normalizedSearch))
}

/**
 * A service matches if it belongs to at least one of the selected categories. No selected
 * categories means no category filter.
 */
const matchesCategories = (
  service: MunicipalServiceListItemEntityFragment,
  categorySlugs: string[],
) => {
  if (categorySlugs.length === 0) {
    return true
  }

  return service.categories.some(
    (category) => isDefined(category) && categorySlugs.includes(category.slug),
  )
}

export const filterMunicipalServices = (
  services: MunicipalServiceListItemEntityFragment[],
  { search, categorySlugs }: { search: string; categorySlugs: string[] },
) =>
  services.filter(
    (service) => matchesSearch(service, search) && matchesCategories(service, categorySlugs),
  )

/**
 * Number of services matching the search in each category, keyed by category slug. It ignores the
 * selected categories, so that each count says how many results checking that category adds.
 */
export const getCategoryCounts = (
  services: MunicipalServiceListItemEntityFragment[],
  search: string,
) => {
  const counts: Partial<Record<string, number>> = {}

  services
    .filter((service) => matchesSearch(service, search))
    .forEach((service) => {
      service.categories.filter(isDefined).forEach((category) => {
        counts[category.slug] = (counts[category.slug] ?? 0) + 1
      })
    })

  return counts
}
