import { useMemo } from 'react'

import logger from '@/src/frontend/utils/logger'

// useful if you're getting json as a string in your component and don't want to tie it's parsing to each render or a pre-existing effect hook
export const useJsonParseMemo = <T>(stringToParse: string | undefined | null) =>
  useMemo<T | null>(() => {
    try {
      if (!stringToParse) {
        return null
      }

      return JSON.parse(stringToParse) as T
    } catch (error) {
      logger.error({ err: error, stringToParse }, 'Error parsing JSON: ')
    }

    return null
  }, [stringToParse])
