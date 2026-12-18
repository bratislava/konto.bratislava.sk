import { debounce, parseAsArrayOf, parseAsString, useQueryState } from 'nuqs'
import { useState } from 'react'

const SEARCH_URL_UPDATE_DEBOUNCE_MS = 300

/**
 * Selected categories (`?kategoria=a,b`) and search (`?hladat=...`) are kept in the URL, so links
 * and reloads restore them. A single category link (`?kategoria=a`) parses as one category.
 * The current page is local state and resets whenever the filters change.
 */
export const useMunicipalServicesFilters = () => {
  const [categorySlugs, setCategorySlugsQueryParam] = useQueryState(
    'kategoria',
    parseAsArrayOf(parseAsString).withDefault([]).withOptions({ history: 'replace' }),
  )
  const [search, setSearchQueryParam] = useQueryState(
    'hladat',
    parseAsString.withDefault('').withOptions({ history: 'replace' }),
  )
  const [currentPage, setCurrentPage] = useState<number>(1)

  const setCategorySlugs = (newCategorySlugs: string[]) => {
    setCurrentPage(1)
    // eslint-disable-next-line @typescript-eslint/no-floating-promises
    setCategorySlugsQueryParam(newCategorySlugs)
  }

  const toggleCategory = (slug: string) => {
    setCategorySlugs(
      categorySlugs.includes(slug)
        ? categorySlugs.filter((categorySlug) => categorySlug !== slug)
        : [...categorySlugs, slug],
    )
  }

  const setSearch = (newSearch: string) => {
    setCurrentPage(1)
    // The state updates immediately, only the URL update is debounced.
    // eslint-disable-next-line @typescript-eslint/no-floating-promises
    setSearchQueryParam(newSearch, {
      limitUrlUpdates: newSearch ? debounce(SEARCH_URL_UPDATE_DEBOUNCE_MS) : undefined,
    })
  }

  const clearAll = () => {
    setCategorySlugs([])
    setSearch('')
  }

  return {
    categorySlugs,
    setCategorySlugs,
    toggleCategory,
    search,
    setSearch,
    clearAll,
    currentPage,
    setCurrentPage,
  } as const
}
