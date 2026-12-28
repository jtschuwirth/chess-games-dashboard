import { addDays, chessDayKey, dayKey, keyToDate } from './days'
import { poolKey } from './ratings'
import type { GameRecord, Source, TimeClass } from '@/types/chess'

/**
 * Your rating at the close of each day you played, per pool.
 *
 * Derived from the games and then stored, which is unusual here — almost everything else
 * is computed on read. The reason is that it has to outlive the games it came from: the
 * app holds the last N games you synced, so once older games age out, the only record
 * that you were 1550 in March is this one. Rebuilt from whatever games are present on
 * every sync, and a rebuild only ever adds days, never removes them.
 */

export interface TrackedPool {
  /** Stable key, used in storage and in the UI. */
  id: string
  source: Source
  /** Absent on an over-the-board list, which need not be about one speed. */
  timeClass?: TimeClass
  label: string
  /** Short form for a chart legend. */
  short: string
}

/**
 * The pools worth following. A rating only means something against the pool it was
 * earned in — a site keeps one per time class — so these are named pairs rather than one
 * number, and the list is short because tracking everything tracks nothing.
 */
export const TRACKED_POOLS: TrackedPool[] = [
  {
    id: 'chesscom:rapid',
    source: 'chesscom',
    timeClass: 'rapid',
    label: 'chess.com rapid',
    short: 'cc rapid',
  },
  {
    id: 'chesscom:blitz',
    source: 'chesscom',
    timeClass: 'blitz',
    label: 'chess.com blitz',
    short: 'cc blitz',
  },
  {
    id: 'lichess:classical',
    source: 'lichess',
    timeClass: 'classical',
    label: 'lichess classical',
    short: 'li classical',
  },
  /*
    Over the board, from the games you paste in that name no rating list; a list is a pool
    of its own, see `poolsIn`. The rating is the one the PGN or the
    game's Edit form gives you, which for a federation is the published list rather than
    a figure that moves after every game — so this reads as a step at each new list.
  */
  {
    id: 'upload:classical',
    source: 'upload',
    timeClass: 'classical',
    label: 'OTB classical',
    short: 'OTB',
  },
]

const UPLOAD = 'upload:'

/** The tracked pools, then every over-the-board rating list the history holds. */
export function poolsIn(history: RatingHistory): TrackedPool[] {
  const ids = new Set(Object.values(history).flatMap(pools => Object.keys(pools)))
  const lists = [...ids]
    .filter(id => id.startsWith(UPLOAD) && !TRACKED_POOLS.some(pool => pool.id === id))
    .sort()
    .map((id): TrackedPool => {
      const name = id.slice(UPLOAD.length)
      return { id, source: 'upload', label: name, short: name }
    })
  return [...TRACKED_POOLS, ...lists]
}

/** The pools a plan follows: the ones it names, in the app's order, or all of them. */
export function poolsFollowed(ids: string[] | undefined, history: RatingHistory): TrackedPool[] {
  const pools = poolsIn(history)
  return ids ? pools.filter(pool => ids.includes(pool.id)) : pools
}

/** `{ '2026-10-04': { 'chesscom:rapid': 1624 } }` — only days that had a game. */
export type RatingHistory = Record<string, Record<string, number>>

/** One stored document per year, so a long history is a handful of reads, not hundreds. */
export interface RatingYear {
  year: string
  days: RatingHistory
}

/**
 * Which pool a game counts towards, or null when it counts towards none.
 *
 * An uploaded game counts towards the list it was rated on, whichever that is. One with
 * no list counts only as classical, which is what a game with no clock reads as. Engine
 * games never count, nor does a rating of 0, which over the board is having none yet.
 */
function poolOf(game: GameRecord): string | null {
  if (game.opponentIsBot || !game.userRating) return null
  const id = poolKey(game)
  return game.ratingList || TRACKED_POOLS.some(pool => pool.id === id) ? id : null
}

/**
 * The closing rating of every day that had a game, from the games given.
 *
 * "Closing" is the rating after the last game of that chess day — which runs 6am to 6am,
 * so a session that ran past midnight closes the day it started in. Stored ratings are
 * post-game on both providers, so the last game's `userRating` is already the close.
 */
export function closingRatings(games: GameRecord[]): RatingHistory {
  const latest = new Map<string, { playedAt: number; rating: number }>()

  for (const game of games) {
    const pool = poolOf(game)
    if (!pool) continue

    const key = `${chessDayKey(game.playedAt)}|${pool}`
    const current = latest.get(key)
    if (!current || game.playedAt > current.playedAt) {
      latest.set(key, { playedAt: game.playedAt, rating: game.userRating as number })
    }
  }

  const history: RatingHistory = {}
  for (const [key, entry] of latest) {
    const [day, poolId] = key.split('|')
    history[day] = { ...history[day], [poolId]: entry.rating }
  }
  return history
}

/**
 * A rebuild merged onto what is already stored, newer days winning.
 *
 * Only ever adds: the games that produced an old day may be long gone from the app, and
 * a rebuild that dropped those days would quietly erase the history it exists to keep.
 *
 * Over the board is the exception. Those games are never aged out, so the rebuild is the
 * whole truth about them, and keeping the old close would leave a game counted in the pool
 * it was in before you said which list it was rated on.
 */
export function mergeHistory(stored: RatingHistory, rebuilt: RatingHistory): RatingHistory {
  const merged: RatingHistory = {}
  for (const [day, pools] of Object.entries(stored)) {
    const kept = Object.entries(pools).filter(([id]) => !id.startsWith(UPLOAD))
    if (kept.length > 0) merged[day] = Object.fromEntries(kept)
  }
  for (const [day, pools] of Object.entries(rebuilt)) {
    merged[day] = { ...merged[day], ...pools }
  }
  return merged
}

export function joinYears(years: RatingYear[]): RatingHistory {
  return years.reduce<RatingHistory>((all, year) => ({ ...all, ...year.days }), {})
}

/**
 * Your rating in a pool on a given day: that day's close, or the last close before it.
 *
 * Carried forward rather than stored per day, because a rating does not change on a day
 * you did not play — writing it down again would be the same number on a thousand rows.
 */
export function ratingOn(history: RatingHistory, poolId: string, day: string): number | null {
  const exact = history[day]?.[poolId]
  if (typeof exact === 'number') return exact

  let best: { day: string; rating: number } | null = null
  for (const [key, pools] of Object.entries(history)) {
    const rating = pools[poolId]
    if (typeof rating !== 'number' || key > day) continue
    if (!best || key > best.day) best = { day: key, rating }
  }
  return best?.rating ?? null
}

/** The day keys the history knows about, oldest first. */
export function daysKnown(history: RatingHistory): string[] {
  return Object.keys(history).sort()
}

export interface RatingPoint {
  day: string
  /** Local midnight of that day, for formatting. */
  at: number
  rating: number
}

export interface PoolSeries {
  pool: TrackedPool
  points: RatingPoint[]
  first: number | null
  last: number | null
  change: number | null
  low: number | null
  high: number | null
}

/**
 * One series per pool across a date range, with a point on every day in it.
 *
 * Every day rather than only the days you played, because gaps in a rating chart read as
 * volatility that is not there: a fortnight off looks like a cliff when the two games
 * either side are drawn next to each other. A flat stretch is the truth.
 */
export function seriesInRange(
  history: RatingHistory,
  from: number,
  to: number,
  pools: TrackedPool[] = poolsIn(history),
): PoolSeries[] {
  return pools.map(pool => {
    const points: RatingPoint[] = []

    for (let at = from; at <= to; at = addDays(at, 1)) {
      const day = dayKey(at)
      const rating = ratingOn(history, pool.id, day)
      if (rating !== null) points.push({ day, at, rating })
    }

    const values = points.map(point => point.rating)

    return {
      pool,
      points,
      first: values[0] ?? null,
      last: values[values.length - 1] ?? null,
      change: values.length >= 2 ? values[values.length - 1] - values[0] : null,
      low: values.length > 0 ? Math.min(...values) : null,
      high: values.length > 0 ? Math.max(...values) : null,
    }
  })
}

/** The first and last day anything is known about, for a default range. */
export function historyRange(history: RatingHistory): { from: number; to: number } | null {
  const days = daysKnown(history)
  if (days.length === 0) return null
  return { from: keyToDate(days[0]), to: keyToDate(days[days.length - 1]) }
}
