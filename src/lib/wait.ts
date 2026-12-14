import { useSyncExternalStore } from 'react'

/**
 * A button that has to rest between presses, on this device.
 *
 * Kept in localStorage rather than in a page's state, so neither a reload nor a second tab
 * is a way round it: what it protects is a site's rate limit, or the day's database reads.
 */

const keyFor = (name: string) => `wait:${name}`

export function startWait(name: string, seconds: number): void {
  try {
    window.localStorage.setItem(keyFor(name), String(Date.now() + seconds * 1000))
  } catch {
    // blocked storage costs the wait, not the button
  }
}

export function endWait(name: string): void {
  try {
    window.localStorage.removeItem(keyFor(name))
  } catch {}
}

export function secondsLeft(name: string): number {
  try {
    const until = Number(window.localStorage.getItem(keyFor(name)) ?? 0)
    return Math.max(0, Math.ceil((until - Date.now()) / 1000))
  } catch {
    return 0
  }
}

function everySecond(onChange: () => void): () => void {
  const timer = window.setInterval(onChange, 1000)
  return () => window.clearInterval(timer)
}

/** Seconds still to wait, counting down on screen. */
export function useSecondsLeft(name: string): number {
  return useSyncExternalStore(
    everySecond,
    () => secondsLeft(name),
    () => 0,
  )
}

/** `95` as `1:35`. */
export function formatWait(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
