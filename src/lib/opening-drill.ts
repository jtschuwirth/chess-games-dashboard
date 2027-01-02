/**
 * Training the repertoire: one question for every position in it where the move is yours.
 *
 * What was played in your games is kept apart from what you answered here. A game that left
 * the repertoire at a position marks its question as one to reinforce, and is never counted
 * as an answer.
 */
import { UNCLASSIFIED_OPENING } from './dashboard-filters'
import { matchesRecord, drillWeight, readRecordFilter, shuffleByWeight, type RecordState } from './drill'
import { isFor, keysAlong, START_KEY, type Book, type BookReading, type Repertoire } from './repertoire'
import type { Color, DrillStat, GameRecord, OpeningLine } from '@/types/chess'

/** A game of yours that played something else where you had a move prepared. */
export interface Slip {
  gameId: string
  ply: number
  playedAt: number
  opponent: string
  /** What you played instead. */
  san: string
}

export interface OpeningCard {
  key: string
  color: Color
  /** The position, as the book names it. */
  position: string
  /** The shortest saved way there, played out before the move is asked. */
  line: string[]
  /** The saved openings the line goes through, in the order it reaches them. */
  openings: string[]
  stat: DrillStat | null
  /** Latest first. */
  slips: Slip[]
}

/** Your answers, by colour and then position, and how many moves you answered each chess day. */
export interface OpeningPractice {
  drills: Record<Color, Record<string, DrillStat>>
  days: Record<string, number>
}

export const cardKey = (color: Color, position: string) => `${color} ${position}`

/** Where your games left the repertoire by a move of your own, by card. */
export function slipsOf(games: GameRecord[], readings: Map<string, BookReading>): Map<string, Slip[]> {
  const out = new Map<string, Slip[]>()
  for (const game of [...games].sort((a, b) => b.playedAt - a.playedAt)) {
    const reading = readings.get(game.id)
    if (reading?.exit !== 'you') continue
    const key = cardKey(game.color, reading.key)
    const slip = {
      gameId: game.id,
      ply: reading.ply,
      playedAt: game.playedAt,
      opponent: game.opponent,
      san: game.moves[reading.ply],
    }
    out.set(key, [...(out.get(key) ?? []), slip])
  }
  return out
}

/** Every position either colour's book has a move of yours for, the nearest the start first. */
export function openingCards(
  repertoire: Repertoire,
  openings: OpeningLine[],
  drills: OpeningPractice['drills'],
  slips: Map<string, Slip[]>,
): OpeningCard[] {
  return (['white', 'black'] as const).flatMap(color => {
    const book = repertoire[color]
    const named = new Map<string, string[]>()
    for (const opening of openings.filter(one => isFor(one, color))) {
      for (const key of opening.keys) named.set(key, [...(named.get(key) ?? []), opening.id])
    }

    const cards: OpeningCard[] = []
    const seen = new Set([START_KEY])
    const queue = [{ position: START_KEY, line: [] as string[], through: [] as string[] }]
    // it grows as it is walked, so every position is met by its shortest line
    for (const { position, line, through } of queue) {
      const moves = Object.entries(book[position]?.moves ?? {})
      if (moves.length > 0 && (line.length % 2 === 0) === (color === 'white')) {
        const key = cardKey(color, position)
        cards.push({
          key,
          color,
          position,
          line,
          openings: through,
          stat: drills[color][position] ?? null,
          slips: slips.get(key) ?? [],
        })
      }
      for (const [san, to] of moves) {
        if (seen.has(to)) continue
        seen.add(to)
        queue.push({ position: to, line: [...line, san], through: [...new Set([...through, ...(named.get(to) ?? [])])] })
      }
    }
    return cards
  })
}

/** Whether a move keeps you in the repertoire: one saved here, or another way into a saved position. */
export const staysInBook = (book: Book, position: string, san: string, to: string): boolean =>
  Boolean(book[position]?.moves[san] || book[to])

/** Missed in a game and not found here since that game. */
export function toReinforce({ slips, stat }: Pick<OpeningCard, 'slips' | 'stat'>): boolean {
  return slips.length > 0 && !(stat?.lastCorrect && stat.lastAt > slips[0].playedAt)
}

/** How often a move comes up: one a game cost you twice as often as one never shown, then the drill's own rule. */
export const openingWeight = (card: OpeningCard): number => (toReinforce(card) ? 2 : drillWeight(card.stat))

/** Found nearly every time it was asked, so on the way to another move it is shown instead. */
const settled = (card: OpeningCard): boolean =>
  Boolean(card.stat?.lastCorrect && card.stat.attempts >= 3 && card.stat.correct / card.stat.attempts >= 0.8) &&
  !toReinforce(card)

/**
 * The order to ask in. Weight picks where to go, and the whole branch through it is asked:
 * your moves from the first one down to where it ends. Each is asked once, so the next
 * branch only asks what it does not share with the ones before.
 */
export function dealLines(cards: OpeningCard[], seed: number): OpeningCard[] {
  const order = shuffleByWeight(cards, seed, openingWeight)
  // a card's line always runs through the lines of the cards above it, two moves apart
  const at = (color: Color, line: string[]) => cardKey(color, line.join(' '))
  const byLine = new Map(order.map(card => [at(card.color, card.line), card]))
  const below = new Map<string, OpeningCard[]>()
  for (const card of order) {
    if (card.line.length < 2) continue
    const above = at(card.color, card.line.slice(0, -2))
    below.set(above, [...(below.get(above) ?? []), card])
  }

  const dealt = new Set<OpeningCard>()
  for (const head of order) {
    if (dealt.has(head)) continue
    for (let plies = head.line.length % 2; plies < head.line.length; plies += 2) {
      const card = byLine.get(at(head.color, head.line.slice(0, plies)))
      if (card && !settled(card)) dealt.add(card)
    }
    dealt.add(head)
    let card: OpeningCard | undefined = head
    while ((card = below.get(at(card.color, card.line))?.find(one => !dealt.has(one)))) {
      if (!settled(card)) dealt.add(card)
    }
  }
  return [...dealt]
}

/**
 * How much of a question's line is on the board already, after the last one asked.
 * Any other branch is shown from its first move.
 */
export function alreadyShown(line: string[], last: { line: string[]; played: string | null } | null): number {
  if (!last || last.line.length >= line.length || last.line.some((san, i) => san !== line[i])) return 0
  return last.line.length + (last.played === line[last.line.length] ? 1 : 0)
}

/** What a move is scored under: the openings its line goes through, or that there is none. */
export const filedUnder = (card: OpeningCard): string[] =>
  card.openings.length > 0 ? card.openings : [UNCLASSIFIED_OPENING]

/* ------------------------------------------------------------------ the filter */

export const SLIP_STATES = ['open', 'any'] as const
export type SlipState = (typeof SLIP_STATES)[number]

export interface OpeningDrillFilter {
  record: RecordState[]
  /** Only what your games missed: all of it, or what you have not found here since. */
  slips: SlipState | null
  /** A line of one colour, to be asked only what comes from its last position on. */
  after: { color: Color; line: string[] } | null
}

export const NO_OPENING_FILTER: OpeningDrillFilter = { record: [], slips: null, after: null }

export function writeOpeningFilter({ record, slips, after }: OpeningDrillFilter): Record<string, string> {
  return {
    ...(record.length > 0 && { record: record.join(',') }),
    ...(slips && { slips }),
    ...(after && { side: after.color, line: after.line.join(',') }),
  }
}

export function readOpeningFilter(params: URLSearchParams): OpeningDrillFilter {
  const line = (params.get('line') ?? '').split(',').filter(Boolean)
  const color = params.get('side')
  return {
    record: readRecordFilter(params),
    slips: SLIP_STATES.find(state => state === params.get('slips')) ?? null,
    after: line.length > 0 && (color === 'white' || color === 'black') ? { color, line } : null,
  }
}

/** `skip` leaves one row out, so its own chips count what pressing them would give. */
export function matchesOpeningFilter(card: OpeningCard, filter: OpeningDrillFilter, skip?: 'record' | 'slips'): boolean {
  return (
    (skip === 'record' || matchesRecord(card.stat, filter.record)) &&
    (skip === 'slips' || !filter.slips || (filter.slips === 'any' ? card.slips.length > 0 : toReinforce(card)))
  )
}

/** The Practice address that asks a line from its last position on, or everything of a colour. */
export function openingDrillHref(color: Color, line: string[]): string {
  const after = line.length > 0 ? { color, line } : null
  const params = new URLSearchParams({ drill: 'openings', ...writeOpeningFilter({ ...NO_OPENING_FILTER, after }) })
  if (!after) params.set('color', color)
  return `/learn?${params}`
}

/** The position a line ends in. */
export const endOf = (line: string[]): string => keysAlong(line)[line.length]
