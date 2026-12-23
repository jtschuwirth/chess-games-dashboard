'use client'

import { useSyncExternalStore } from 'react'
import { onSlice, sectionHref, sliceNow } from '@/lib/nav'

/** Links to the sections, kept up to date with the filters you have on. */
export function useSectionHref(): (href: string) => string {
  const slice = useSyncExternalStore(onSlice, sliceNow, () => null)
  return href => sectionHref(href, slice)
}
