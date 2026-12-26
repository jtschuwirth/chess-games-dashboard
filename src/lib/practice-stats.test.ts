import { describe, expect, it } from 'vitest'
import { hardest, scoreOf, scoresBy } from './practice-stats'

const card = (key: string, tags: string[], correct: number, attempts: number, lastCorrect = correct === attempts) => ({
  key,
  tags,
  stat: attempts === 0 ? null : { attempts, correct, lastAt: 1, lastCorrect },
})

const cards = [
  card('a', ['fork'], 0, 1),
  card('b', ['pin'], 1, 10),
  card('c', ['pin', 'fork'], 3, 3),
  card('d', ['skewer'], 0, 0),
]

describe('practice stats', () => {
  it('adds the answers up and leaves what was never asked out of the rate', () => {
    expect(scoreOf(cards)).toEqual({ total: 4, tried: 3, missed: 2, attempts: 14, correct: 4 })
  })

  it('splits them by tag, worst first, without the tags never asked', () => {
    expect(scoresBy(cards, one => one.tags).map(one => [one.key, one.correct, one.attempts])).toEqual([
      ['pin', 4, 13],
      ['fork', 3, 4],
    ])
  })

  it('ranks nine misses in ten above one in one, and leaves out what you always got', () => {
    expect(hardest(cards, 5).map(one => one.key)).toEqual(['b', 'a'])
  })
})
