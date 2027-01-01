/**
 * The positions you picked to play out against the engine, wherever they came from: a game,
 * a pattern's example, an exercise, or one you remember. Each is a document with its own
 * tags and its own record, so a set to drill is a set of tags and not of places.
 */
import { sideToMove } from './board'
import { matchesRecord, type RecordState } from './drill'
import { carriesEveryTag } from './mistakes'
import { sansAlong } from './movetree'
import { positionKey } from './opening'
import { fenIsValid, lineHome, lineOrientation, lineTree } from './pattern'
import { positionAfter, reachedGoal, triesAt } from './practice'
import { readTags } from './study-tags'
import { flatTags, type TagGroup } from './tags'
import type {
  Color,
  DrillGoal,
  DrillOrigin,
  DrillPosition,
  DrillStat,
  PatternLine,
  PatternRecord,
} from '@/types/chess'

/** Maia reads eight positions back, so no more of the way there is kept. */
const BEFORE = 8

/** The position itself, so that one position can only be in the drills once. */
export function drillId(fen: string): string {
  return positionKey(fen).replaceAll('/', '_').replaceAll(' ', '.')
}

/** The id each example would have as a drill, from where it opens. One already over cannot be played out. */
export function exampleDrillIds({ examples }: Pick<PatternRecord, 'examples'>): string[] {
  return examples.flatMap(example => {
    const tree = lineTree(example)
    const { fen, over } = positionAfter(tree.startFen, sansAlong(tree, lineHome(tree, example.startPly)))
    return over ? [] : [drillId(fen)]
  })
}

/** Only first tries count: one played again straight after is practice, and carries no goal. */
export function drillStat({ practice }: Pick<DrillPosition, 'practice'>): DrillStat | null {
  const tries = Object.values(practice ?? {})
    .filter(one => one.goal)
    .sort((a, b) => b.at - a.at)
  if (tries.length === 0) return null
  const right = tries.map(one => reachedGoal(one.goal!, one.result))
  return {
    attempts: tries.length,
    correct: right.filter(Boolean).length,
    lastAt: tries[0].at,
    lastCorrect: right[0],
  }
}

function readOrigin(raw: unknown): DrillOrigin {
  const { kind, id, at } = (raw ?? {}) as { kind?: unknown; id?: unknown; at?: unknown }
  if (typeof id !== 'string') return { kind: 'own' }
  if (kind === 'game') return { kind, id, ...(typeof at === 'number' && { at }) }
  if (kind === 'exercise' && typeof at === 'string') return { kind, id, at }
  return kind === 'pattern' ? { kind, id } : { kind: 'own' }
}

/** A stored position, or null when its board will not read: nothing can be done with one. */
export function normalizeDrill(raw: Partial<DrillPosition> & { id: string }): DrillPosition | null {
  if (typeof raw.fen !== 'string' || !fenIsValid(raw.fen)) return null
  return {
    id: raw.id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Position',
    fen: raw.fen,
    before: Array.isArray(raw.before) ? raw.before : [],
    color: raw.color === 'black' ? 'black' : 'white',
    goal: raw.goal === 'draw' ? 'draw' : 'win',
    ...(raw.bot === 'maia' && { bot: 'maia' as const }),
    tags: readTags(raw.tags),
    origin: readOrigin(raw.origin),
    ...(raw.practice && { practice: raw.practice }),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
  }
}

/** What a save writes. The tries are left out: they are added one at a time, and never by the form. */
export function drillBody(drill: DrillPosition): Omit<DrillPosition, 'id' | 'practice'> {
  return {
    name: drill.name.trim() || 'Position',
    fen: drill.fen,
    before: drill.before.slice(-BEFORE),
    color: drill.color,
    goal: drill.goal,
    ...(drill.bot && { bot: drill.bot }),
    tags: readTags(drill.tags),
    origin: drill.origin,
    createdAt: drill.createdAt,
  }
}

export const ORIGIN_LABEL: Record<DrillOrigin['kind'], string> = {
  game: 'Your games',
  pattern: 'Patterns',
  exercise: 'Exercises',
  own: 'Added by hand',
}

/** Where a position came from, to go and write it up. Null for one added by hand. */
export function originLink(origin: DrillOrigin): { href: string; label: string } | null {
  switch (origin.kind) {
    case 'game':
      return { href: `/games/${origin.id}${origin.at === undefined ? '' : `?ply=${origin.at}`}`, label: 'Open the game' }
    case 'pattern':
      return { href: `/patterns/${origin.id}`, label: 'Open the pattern' }
    case 'exercise':
      return { href: `/guides/${origin.id}?open=${encodeURIComponent(origin.at)}`, label: 'Open the exercise' }
    default:
      return null
  }
}

/** Which positions to play. All of the tags picked, any of the rest, and an empty list asks nothing. */
export interface DrillFilter {
  goal: DrillGoal | null
  from: DrillOrigin['kind'][]
  tags: string[]
  record: RecordState[]
}

/** `ignore` leaves one row out, which is how that row's own chips are counted. */
export function matchesPosition(drill: DrillPosition, filter: DrillFilter, ignore?: keyof DrillFilter): boolean {
  return (
    (ignore === 'goal' || !filter.goal || drill.goal === filter.goal) &&
    (ignore === 'from' || filter.from.length === 0 || filter.from.includes(drill.origin.kind)) &&
    (ignore === 'tags' || carriesEveryTag(drill.tags, filter.tags)) &&
    (ignore === 'record' || matchesRecord(drillStat(drill), filter.record))
  )
}

/* ---- the drills that used to be a field on a pattern's example */

const WORTH: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 }

/** White's material less Black's, in pawns. */
function edge(fen: string): number {
  return [...fen.split(' ')[0]].reduce((sum, piece) => {
    const worth = WORTH[piece.toLowerCase()] ?? 0
    return sum + (piece === piece.toLowerCase() ? -worth : worth)
  }, 0)
}

/** The side an example was played from: as it was turned, else whoever has less to hold a draw. */
function exampleSide(line: PatternLine, fen: string, goal: DrillGoal): Color {
  if (line.orientation) return line.orientation
  const up = edge(fen)
  if (goal === 'draw' && up !== 0) return up > 0 ? 'black' : 'white'
  return line.startFen ? lineOrientation(line) : sideToMove(fen)
}

/** The positions the examples of these patterns were drilled on, each with the tries made at it. */
export function drillsFromPatterns(patterns: PatternRecord[]): DrillPosition[] {
  const found = new Map<string, DrillPosition>()

  for (const pattern of patterns) {
    for (const example of pattern.examples) {
      const goal = example.drill
      if (!goal) continue
      const tree = lineTree(example)
      const { fen, before, over } = positionAfter(tree.startFen, sansAlong(tree, lineHome(tree, example.startPly)))
      if (over) continue
      const id = drillId(fen)
      const twin = found.get(id)
      const tries = triesAt(pattern.practice, fen).filter(one => one.goal)
      found.set(id, {
        id,
        name: twin?.name ?? pattern.name,
        fen: twin?.fen ?? fen,
        before: twin?.before ?? before,
        color: twin?.color ?? exampleSide(example, fen, goal),
        goal: twin?.goal ?? goal,
        ...((twin ? twin.bot : example.drillBot) && { bot: 'maia' as const }),
        tags: readTags([...(twin?.tags ?? []), ...pattern.tags]),
        origin: twin?.origin ?? { kind: 'pattern', id: pattern.id },
        practice: { ...twin?.practice, ...Object.fromEntries(tries.map(one => [String(one.at), one])) },
        createdAt: twin?.createdAt ?? pattern.createdAt,
      })
    }
  }
  return [...found.values()]
}

/** A vocabulary with these tags of another one in it, in groups of the same names and by the same ids. */
export function withCopiedTags(groups: TagGroup[], from: TagGroup[], ids: string[]): TagGroup[] {
  const held = new Set(flatTags(groups).map(tag => tag.id))
  let next = groups
  for (const group of from) {
    const tags = group.tags
      .filter(tag => ids.includes(tag.id) && !held.has(tag.id))
      .map(({ id, name, color }) => ({ id, name, ...(color && { color }) }))
    if (tags.length === 0) continue
    next = next.some(one => one.name === group.name)
      ? next.map(one => (one.name === group.name ? { ...one, tags: [...one.tags, ...tags] } : one))
      : [...next, { id: group.id, name: group.name, tags }]
  }
  return next
}
