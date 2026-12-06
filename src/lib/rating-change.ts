import { withRatingsBefore } from './ratings'
import type { GameRecord, Source, TimeClass } from '@/types/chess'

/**
 * Where a game's rating change came from, which is also how far to trust it.
 *
 * `reported` is the site's own figure (lichess), `entered` is what you typed on an
 * uploaded game, and `derived` is chess.com's: its archive carries only the rating after
 * a game, so the change is that minus the rating after the game before it in the same
 * pool — exact when both games are stored, and missing rather than guessed when they are
 * not.
 */
export type ChangeOrigin = 'reported' | 'entered' | 'derived'

export interface RatingChange {
  delta: number
  origin: ChangeOrigin
}

/**
 * Every game's rating change that can be known, by id.
 *
 * Built over **all** the games rather than a slice, because the derived half needs each
 * game's predecessor in its pool, and the predecessor is very often outside whatever the
 * filters are showing — the previous rapid game was in a different opening.
 *
 * Lichess games with no stored change were synced before the change was kept, and are
 * left out rather than derived: the rating they stored is the one going *in*, so the
 * difference between two of them is the previous game's change, not this one's. A
 * re-sync fills them.
 */
export function ratingChanges(games: GameRecord[]): Map<string, RatingChange> {
  const changes = new Map<string, RatingChange>()

  for (const game of games) {
    if (typeof game.ratingChange === 'number' && Number.isFinite(game.ratingChange)) {
      changes.set(game.id, {
        delta: game.ratingChange,
        origin: game.source === 'upload' ? 'entered' : 'reported',
      })
    }
  }

  const chesscom = games.filter(game => game.source === 'chesscom' && !changes.has(game.id))
  if (chesscom.length > 0) {
    // the pools want every chess.com game, including the ones already carrying a figure
    for (const rated of withRatingsBefore(games.filter(game => game.source === 'chesscom'))) {
      if (changes.has(rated.id)) continue
      if (rated.ratingBefore === null || rated.userRating === null) continue
      changes.set(rated.id, { delta: rated.userRating - rated.ratingBefore, origin: 'derived' })
    }
  }

  return changes
}

/**
 * The one site and the one time class a slice covers, or null when it covers more.
 *
 * A rating only adds up inside its own pool: twelve points of blitz and twelve of rapid
 * are two different numbers, and so are twelve on chess.com and twelve on lichess. So
 * the sum is offered only where every game in the slice shares both — read off the games
 * themselves, which is what "all the controls picked fall in one class" comes to, and
 * which also covers the case where nothing is picked and there is only one class anyway.
 */
export function ratingPool(
  games: GameRecord[],
): { source: Source; timeClass: TimeClass } | null {
  if (games.length === 0) return null
  const { source, timeClass } = games[0]
  for (const game of games) {
    if (game.source !== source || game.timeClass !== timeClass) return null
  }
  return { source, timeClass }
}

export interface EloTally {
  /** Net rating over the games that carry a change. */
  net: number
  /** How many of them carry one. */
  counted: number
  /** How many games there were. */
  games: number
}

export function eloTally(games: GameRecord[], changes: Map<string, RatingChange>): EloTally {
  let net = 0
  let counted = 0
  for (const game of games) {
    const change = changes.get(game.id)
    if (!change) continue
    net += change.delta
    counted++
  }
  return { net, counted, games: games.length }
}

/** `+12`, `−8`, `0` — a signed figure with a real minus sign, which a hyphen is not. */
export function formatDelta(delta: number): string {
  const rounded = Math.round(delta)
  if (rounded > 0) return `+${rounded}`
  if (rounded < 0) return `−${Math.abs(rounded)}`
  return '0'
}

/**
 * A rating change typed the way it is said: `+8`, `-12`, `−5`, `7`.
 *
 * Null for an empty box, which is how a figure is cleared, and `undefined` for anything
 * it cannot read — the two have to differ, because one is a request and the other is a
 * typo.
 */
export function parseDeltaInput(raw: string): number | null | undefined {
  const text = raw.trim().replace('−', '-')
  if (text.length === 0) return null
  if (!/^[+-]?\d{1,4}$/.test(text)) return undefined
  return Number(text)
}

const CLASS_ORDER: TimeClass[] = ['bullet', 'blitz', 'rapid', 'classical', 'daily']
const SITE_NAME: Record<Source, string> = { chesscom: 'Chess.com', lichess: 'Lichess', upload: 'Uploaded' }

export interface PoolColumn {
  /** `source|timeClass`, the pool a rating belongs to. */
  key: string
  /** The class alone when every pool is on one site, the site and the class otherwise. */
  label: string
}

export function poolKeyOf(game: GameRecord): string {
  return `${game.source}|${game.timeClass}`
}

/**
 * The pools a slice covers that have a rating change to add up, fastest class first.
 *
 * One column per pool rather than one sum, because the question is whether the lines
 * you lose rating in at blitz are the ones you lose it in at rapid — and a sum across
 * the two would answer neither. A pool with no change at all (uploads nobody filled in)
 * gets no column: a column of dashes is a column of nothing.
 */
export function poolColumns(games: GameRecord[], changes: Map<string, RatingChange>): PoolColumn[] {
  const pools = new Map<string, { source: Source; timeClass: TimeClass }>()
  for (const game of games) {
    if (changes.has(game.id)) pools.set(poolKeyOf(game), { source: game.source, timeClass: game.timeClass })
  }

  const sites = new Set([...pools.values()].map(pool => pool.source))
  return [...pools.entries()]
    .sort(
      ([, a], [, b]) =>
        a.source.localeCompare(b.source) ||
        CLASS_ORDER.indexOf(a.timeClass) - CLASS_ORDER.indexOf(b.timeClass),
    )
    .map(([key, pool]) => ({
      key,
      label: sites.size > 1 ? `${SITE_NAME[pool.source]} ${pool.timeClass}` : pool.timeClass,
    }))
}

/** The tally in each pool, for one row of games. */
export function eloByPool(
  games: GameRecord[],
  changes: Map<string, RatingChange>,
  columns: PoolColumn[],
): Record<string, EloTally> {
  const result: Record<string, EloTally> = {}
  for (const column of columns) {
    result[column.key] = eloTally(
      games.filter(game => poolKeyOf(game) === column.key),
      changes,
    )
  }
  return result
}
