/** What your answers in Practice add up to. Read off the records, so nothing is stored for it. */
import type { DrillStat } from '@/types/chess'

interface Drilled {
  stat: DrillStat | null
}

export interface Score {
  /** Everything there is to ask, and how much of it you have been asked. */
  total: number
  tried: number
  /** Things you got wrong the last time they came up. */
  missed: number
  attempts: number
  correct: number
}

export function scoreOf(cards: Drilled[]): Score {
  const score: Score = { total: cards.length, tried: 0, missed: 0, attempts: 0, correct: 0 }
  for (const { stat } of cards) {
    if (!stat || stat.attempts === 0) continue
    score.tried++
    if (!stat.lastCorrect) score.missed++
    score.attempts += stat.attempts
    score.correct += stat.correct
  }
  return score
}

/**
 * How badly something is going. One miss out of one is less certain than nine out of ten,
 * so every record starts from one right and one wrong.
 */
export function trouble({ attempts, correct }: Pick<Score, 'attempts' | 'correct'>): number {
  return 1 - (correct + 1) / (attempts + 2)
}

/** The answers split by something the cards carry, worst first. What was never asked is left out. */
export function scoresBy<T extends Drilled>(cards: T[], keysOf: (card: T) => (string | null)[]): (Score & { key: string })[] {
  const groups = new Map<string, T[]>()
  for (const card of cards) {
    for (const key of new Set(keysOf(card))) {
      if (key !== null) groups.set(key, [...(groups.get(key) ?? []), card])
    }
  }
  return [...groups]
    .map(([key, found]) => ({ key, ...scoreOf(found) }))
    .filter(score => score.attempts > 0)
    .sort((a, b) => trouble(b) - trouble(a) || b.attempts - a.attempts)
}

/** The things you got wrong at least once, worst first. */
export function hardest<T extends Drilled>(cards: T[], most: number): (T & { stat: DrillStat })[] {
  return cards
    .filter((card): card is T & { stat: DrillStat } => card.stat !== null && card.stat.correct < card.stat.attempts)
    .sort((a, b) => trouble(b.stat) - trouble(a.stat) || b.stat.attempts - a.stat.attempts)
    .slice(0, most)
}
