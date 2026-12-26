import type { IconName } from '@/components/ui/Icon'

/**
 * The sections of the app, in one list: the sidebar, the phone's tabs, the "Everything"
 * page and the rule that works out what Back should say are all drawn from it.
 */

export const NAV_GROUPS = ['Start', 'Review', 'Train', 'Library', 'Account'] as const
export type NavGroup = (typeof NAV_GROUPS)[number]

export interface NavSection {
  /** The section's own page, and the prefix every page inside it starts with. */
  href: string
  title: string
  group: NavGroup
  icon: IconName
  /**
   * Whether this section reads the dashboard filter query string.
   *
   * Returning to one means handing the slice back, or Back would land on the page you
   * came from showing something else — which is the same as not going back at all.
   */
  filtered?: boolean
}

export const NAV_SECTIONS: NavSection[] = [
  { href: '/', title: 'Home', group: 'Start', icon: 'home' },
  { href: '/dashboard', title: 'Dashboard', group: 'Review', icon: 'chart', filtered: true },
  { href: '/games', title: 'Games', group: 'Review', icon: 'list', filtered: true },
  { href: '/mistakes', title: 'Mistakes', group: 'Review', icon: 'warning', filtered: true },
  { href: '/learn', title: 'Practice', group: 'Train', icon: 'target', filtered: true },
  { href: '/patterns', title: 'Patterns', group: 'Train', icon: 'puzzle' },
  { href: '/guides', title: 'Exercises', group: 'Train', icon: 'sheet' },
  { href: '/plans', title: 'Plans', group: 'Train', icon: 'calendar' },
  { href: '/openings', title: 'Openings', group: 'Library', icon: 'book' },
  { href: '/studies', title: 'Studies', group: 'Library', icon: 'study' },
  { href: '/models', title: 'Model games', group: 'Library', icon: 'crown' },
  { href: '/players', title: 'Players', group: 'Library', icon: 'people' },
  { href: '/daily', title: 'Daily games', group: 'Library', icon: 'clock' },
  { href: '/settings', title: 'Settings', group: 'Account', icon: 'sliders' },
]

/** The phone's tabs: one per group, opening on that group's first section. */
export const PHONE_TABS: { href: string; title: string; group: NavGroup; icon: IconName }[] = [
  { href: '/', title: 'Home', group: 'Start', icon: 'home' },
  { href: '/dashboard', title: 'Review', group: 'Review', icon: 'chart' },
  { href: '/learn', title: 'Train', group: 'Train', icon: 'target' },
  { href: '/openings', title: 'Library', group: 'Library', icon: 'book' },
  { href: '/menu', title: 'More', group: 'Account', icon: 'menu' },
]

/**
 * Which section a path belongs to — the longest href that owns it.
 *
 * Longest rather than first, so `/patterns/internalise` is Patterns and not whatever happens to
 * come earlier in the list. A path that matches nothing belongs to no section, which is
 * how a `from` nobody wrote is told from one that was.
 */
export function sectionOf(raw: string): NavSection | null {
  const path = raw.split('?')[0]
  let best: NavSection | null = null
  for (const section of NAV_SECTIONS) {
    if (path === section.href || (section.href !== '/' && path.startsWith(`${section.href}/`))) {
      if (!best || section.href.length > best.href.length) best = section
    }
  }
  return best
}

/**
 * Where a link says it came from, as one query parameter.
 *
 * A path on this site and nothing else — no host, no `//` that a browser would read as
 * one. What comes back out is checked against the table rather than trusted, so a
 * hand-typed `?from=https://elsewhere` names no section and the page falls back to where
 * it would have gone anyway.
 */
export function fromParam(path: string): string {
  return `from=${encodeURIComponent(path)}`
}

/** Adds the caller's own page to a link, so what it opens knows the way back. */
export function withFrom(href: string, from: string): string {
  return `${href}${href.includes('?') ? '&' : '?'}${fromParam(from)}`
}

export function readFrom(raw: string | null | undefined): string | null {
  if (!raw) return null
  if (!raw.startsWith('/') || raw.startsWith('//')) return null
  return sectionOf(raw) ? raw : null
}

/** The filters last used, and what each filtered section kept beside them, such as its tab. */
interface Slice {
  search: string
  extras: Record<string, string>
}

// shortcut: kept for the life of the tab, so a reload forgets it; sessionStorage if that is missed
let slice: Slice | null = null
const listeners = new Set<() => void>()

export const sliceNow = () => slice
export function onSlice(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Called by the page showing a slice. A page that only borrows the games, like Home, is not one. */
export function rememberSlice(path: string, search: string, extras: string) {
  const section = sectionOf(path)
  if (!section?.filtered || section.href !== path) return
  slice = { search, extras: { ...slice?.extras, [path]: extras } }
  for (const listener of listeners) listener()
}

/** A section with the filters you last used and the tab you left it on. */
export function sectionHref(href: string, from: Slice | null = slice): string {
  if (!from || !NAV_SECTIONS.some(section => section.filtered && section.href === href)) return href
  const query = [from.search.replace(/^\?/, ''), from.extras[href]].filter(Boolean).join('&')
  return query ? `${href}?${query}` : href
}

export interface BackTarget {
  href: string
  label: string
}

/**
 * What the first breadcrumb should say and where it should go.
 *
 * `from` wins when it names a real section, because that is the page you were actually
 * on; the fallback is what the page would have said on its own — `Patterns` from a
 * write-up — for a link somebody typed or an old one somebody saved.
 *
 * `search` is the dashboard's filter query, handed back only to the sections that read
 * it. Arriving at the dashboard with the filters cleared is not returning to the slice
 * you left.
 */
export function backTarget(
  from: string | null,
  fallback: BackTarget,
  search = '',
): BackTarget {
  const path = readFrom(from)
  if (!path) return fallback

  const section = sectionOf(path)!
  const href =
    section.filtered && path === section.href
      ? sectionHref(path, { search, extras: slice?.extras ?? {} })
      : path
  return { href, label: section.title }
}
