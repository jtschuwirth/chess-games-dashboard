'use client'

import { useSearchParams } from 'next/navigation'
import { readFilters, writeFilters } from '@/lib/dashboard-filters'
import { backTarget, type BackTarget } from '@/lib/nav'

/**
 * The first breadcrumb: the page the link that opened this one came from, or the fallback
 * for a link somebody typed. A section that reads the filters gets them back.
 */
export function useCrumb(fallback: BackTarget): BackTarget {
  const params = useSearchParams()
  return backTarget(params.get('from'), fallback, writeFilters(readFilters(params)))
}
