/**
 * A set of filters you named, to put on in one press. It is kept as the query string the
 * pages already write and read, so a filter added to the app later needs nothing here, and
 * "last 6 months" is counted from the day you use it.
 */
export interface SavedFilter {
  id: string
  name: string
  query: string
}

/** What an address holds that is not a filter you would want back another day. */
const NOT_FILTERS = ['from', 'start', 'game', 'view']

export function filterQuery(raw: string): string {
  const params = new URLSearchParams(raw)
  for (const key of NOT_FILTERS) params.delete(key)
  return params.toString()
}

/** Whether it is about the positions in your games, and not another part of Practice. */
export const ofGames = (saved: SavedFilter) => !new URLSearchParams(saved.query).has('drill')

/** Whether two sets narrow by the same things, whatever order they were picked in. */
export function sameFilters(a: string, b: string, ignore: string[] = []): boolean {
  const plain = (raw: string) =>
    [...new URLSearchParams(filterQuery(raw))]
      .filter(([key]) => !ignore.includes(key))
      .map(([key, value]) => `${key}=${value.split(',').sort().join(',')}`)
      .sort()
      .join('&')
  return plain(a) === plain(b)
}

/** What is on now, with what this page cannot show kept from the set it replaces. */
export function updatedQuery(now: string, before: string, ignore: string[] = []): string {
  const params = new URLSearchParams(filterQuery(now))
  const old = new URLSearchParams(before)
  for (const key of ignore) for (const value of old.getAll(key)) params.append(key, value)
  return params.toString()
}

export function normalizeSavedFilters(raw: unknown): SavedFilter[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap(entry => {
    const { id, name, query } = (entry ?? {}) as Partial<SavedFilter>
    return typeof id === 'string' && typeof name === 'string' && typeof query === 'string' && name.trim()
      ? [{ id, name: name.trim(), query: filterQuery(query) }]
      : []
  })
}
