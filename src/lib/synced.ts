import { useSyncExternalStore } from 'react'

/**
 * How many syncs have brought games in since this tab opened. The sync is in the sidebar
 * and the games are on whatever page is beside it, so a page that shows them puts this in
 * what its loading depends on.
 */
let count = 0
const listeners = new Set<() => void>()

export function gamesSynced(): void {
  count++
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSyncCount(): number {
  return useSyncExternalStore(subscribe, () => count, () => 0)
}

/** The sync dialog is the sidebar's; this is how a page's own button asks for it. */
export const OPEN_SYNC = 'open-sync'
export function openSync(): void {
  window.dispatchEvent(new Event(OPEN_SYNC))
}
