/**
 * Moving one entry of a list to a new place, which every drag-and-drop list here does.
 *
 * Pure and by position, so it can be checked without a pointer: the hook works out where
 * the entry was dropped and this is what that drop means.
 */

/** The list with the entry at `from` taken out and put back at `to`. Out of range: unchanged. */
export function moveTo<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return list
  const next = [...list]
  const [entry] = next.splice(from, 1)
  next.splice(to, 0, entry)
  return next
}

/**
 * The same move, found by id.
 *
 * By id and never by the index a render captured: two moves dispatched in one React batch
 * would otherwise each act on the list as it was drawn rather than as it is.
 */
export function moveIdTo<T extends { id: string }>(list: T[], id: string, to: number): T[] {
  return moveTo(
    list,
    list.findIndex(entry => entry.id === id),
    to,
  )
}
