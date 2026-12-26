/**
 * Playing a pattern out: each of its examples marked to win or to draw is a position
 * to play against the engine until it is won, held or thrown away.
 */
import { sideToMove } from './board'
import { matchesRecord, type RecordState } from './drill'
import { carriesTag } from './mistakes'
import { sansAlong } from './movetree'
import { lineHome, lineOrientation, lineTree } from './pattern'
import { positionAfter, reachedGoal, triesAt } from './practice'
import type { Color, DrillGoal, DrillStat, PatternLine, PatternRecord, PracticeGame } from '@/types/chess'

export interface PlayCard {
  key: string
  patternId: string
  name: string
  tags: string[]
  goal: DrillGoal
  bot: 'stockfish' | 'maia'
  fen: string
  /** The positions that led to it. */
  before: string[]
  color: Color
  /** Your first tries at it. Null when it has never been drilled. */
  stat: DrillStat | null
}

const WORTH: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 }

/** White's material less Black's, in pawns. */
function edge(fen: string): number {
  return [...fen.split(' ')[0]].reduce((sum, piece) => {
    const worth = WORTH[piece.toLowerCase()] ?? 0
    return sum + (piece === piece.toLowerCase() ? -worth : worth)
  }, 0)
}

/**
 * The side you play. The way the example is turned when you turned it; otherwise a draw is
 * held by whoever has less, since the side to move in it is often the one pressing.
 */
export function drillSide(line: PatternLine, fen: string, goal: DrillGoal): Color {
  if (line.orientation) return line.orientation
  const up = edge(fen)
  if (goal === 'draw' && up !== 0) return up > 0 ? 'black' : 'white'
  return line.startFen ? lineOrientation(line) : sideToMove(fen)
}

/** Only the first tries count: one played again straight after is practice, and carries no goal. */
function statAt(practice: Record<string, PracticeGame> | undefined, fen: string): DrillStat | null {
  const tries = triesAt(practice, fen).filter(one => one.goal)
  if (tries.length === 0) return null
  const right = tries.map(one => reachedGoal(one.goal!, one.result))
  return {
    attempts: tries.length,
    correct: right.filter(Boolean).length,
    lastAt: tries[0].at,
    lastCorrect: right[0],
  }
}

/** The positions one pattern has to play: its examples that are drilled. */
export function playCardsOf(pattern: PatternRecord): PlayCard[] {
  const cards = new Map<string, PlayCard>()

  for (const example of pattern.examples) {
    const goal = example.drill
    if (!goal) continue
    const tree = lineTree(example)
    const { fen, before, over } = positionAfter(tree.startFen, sansAlong(tree, lineHome(tree, example.startPly)))
    // two examples can open on one position, and it is one thing to play
    if (over || cards.has(fen)) continue
    cards.set(fen, {
      key: `${pattern.id}:${fen}`,
      patternId: pattern.id,
      name: pattern.name,
      tags: pattern.tags,
      goal,
      bot: example.drillBot ?? 'stockfish',
      fen,
      before,
      color: drillSide(example, fen, goal),
      stat: statAt(pattern.practice, fen),
    })
  }
  return [...cards.values()]
}

/** Which positions to play. Each list is any of the ones picked, and empty is all of them. */
export interface PlayFilter {
  goal: DrillGoal | null
  patterns: string[]
  tags: string[]
  record: RecordState[]
}

/** `ignore` leaves one row out, which is how that row's own chips are counted. */
export function matchesPlay(card: PlayCard, filter: PlayFilter, ignore?: keyof PlayFilter): boolean {
  return (
    (ignore === 'goal' || !filter.goal || card.goal === filter.goal) &&
    (ignore === 'patterns' || filter.patterns.length === 0 || filter.patterns.includes(card.patternId)) &&
    (ignore === 'tags' || carriesTag(card.tags, filter.tags)) &&
    (ignore === 'record' || matchesRecord(card.stat, filter.record))
  )
}
