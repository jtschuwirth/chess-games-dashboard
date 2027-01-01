import { describe, expect, it } from 'vitest'
import { NO_TAG } from './mistakes'
import { normalizePattern } from './pattern'
import { cardsOf, dealOrder, drillCards, dueCards, matchesPatternDrill, reschedule } from './internalise'
import { inTagOrder, moveShownTag, sectionsByTag } from './study-tags'
import type { PatternRecord } from '@/types/chess'

const DAY = 24 * 60 * 60 * 1000

const pattern = (id: string, tags: string[], over: Partial<PatternRecord> = {}) =>
  normalizePattern({
    id,
    name: id,
    tags,
    conditions: [],
    examples: [],
    openingIds: [],
    createdAt: 0,
    essentials: { interactions: [], weaknesses: [], breaks: [{ id: 'b', text: 'a knight on f6' }], survives: [] },
    ...over,
  })

describe('which patterns are drilled', () => {
  const list = [pattern('greco', ['mate']), pattern('lucena', ['endgame']), pattern('bare', [])]

  it('leaves out one marked so, but can still ask it by itself', () => {
    const off = pattern('off', ['mate'], { drillOff: true })
    expect(drillCards([...list, off]).map(card => card.patternId)).not.toContain('off')
    expect(dueCards([off], 0)).toEqual([])
    expect(cardsOf(off)).toHaveLength(1)
  })

  it('keeps any of the tags picked, and the untagged by their own chip', () => {
    const names = (tags: string[]) =>
      drillCards(list)
        .filter(card => matchesPatternDrill(card, { tags, record: [], due: true }, 0))
        .map(card => card.patternId)
    expect(names(['mate', 'endgame'])).toEqual(['greco', 'lucena'])
    expect(names([NO_TAG])).toEqual(['bare'])
    expect(names([])).toHaveLength(3)
  })
})

describe('the pattern itself', () => {
  const at = '8/8/8/1p6/8/1Pk5/8/1K6 w - - 0 1'
  const changed = '8/8/8/8/1p6/1Pk5/8/1K6 w - - 0 1'
  const line = (startFen: string) => ({ title: '', pgn: '', moves: [], startPly: 0, note: '', comments: {}, startFen })
  const essentials = (fen?: string) => ({
    interactions: [], weaknesses: [], survives: [],
    breaks: [{ id: 'b', text: 'the pawn is stopped', ...(fen ? { fen } : {}) }],
  })
  const examples = [line(at), line(changed)]

  it('is asked beside changes that have a board, from the first example only', () => {
    const cards = cardsOf(pattern('opposition', [], { examples, essentials: essentials(changed) }))
    expect(cards.map(card => [card.fen, card.kind === 'boundary' && card.answer])).toEqual([
      [changed, 'fails'],
      [at, 'works'],
    ])
  })

  it('is not asked where the changes are only written, since its board would give it away', () => {
    expect(cardsOf(pattern('opposition', [], { examples, essentials: essentials() }))).toHaveLength(1)
  })

  it('does not lead the deal when it is new and the rest have been seen', () => {
    const stat = { attempts: 1, correct: 1, lastAt: 1, lastCorrect: true, streak: 1, due: DAY }
    const cards = Array.from({ length: 20 }, (_, i) => `p${i}`).flatMap(id =>
      cardsOf(pattern(id, [], { examples, essentials: essentials(changed), drills: { b: stat } })),
    )
    const first = dealOrder(cards, 7).slice(0, 20)
    expect(new Set(first.map(card => card.patternId)).size).toBe(20)
    const real = first.filter(card => card.fen === at).length
    expect(real).toBeGreaterThan(3)
    expect(real).toBeLessThan(17)
  })
})

describe('answering before a card is due', () => {
  const stat = { attempts: 2, correct: 2, lastAt: 0, lastCorrect: true, streak: 2, due: 3 * DAY }

  it('leaves the date alone when right, and brings it back tomorrow when wrong', () => {
    expect(reschedule(stat, true, DAY)).toMatchObject({ attempts: 3, correct: 3, streak: 2, due: 3 * DAY })
    expect(reschedule(stat, false, DAY)).toMatchObject({ streak: 0, due: 2 * DAY })
  })

  it('moves up the ladder once it is due', () => {
    expect(reschedule(stat, true, 3 * DAY)).toMatchObject({ streak: 3, due: 10 * DAY })
  })
})

it('lists each thing once, under the first of its tags the vocabulary names', () => {
  const vocabulary = [
    { id: 'rook', name: 'rook endgame' },
    { id: 'endgame', name: 'endgame' },
  ]
  const items = [['endgame', 'rook'], [], ['endgame'], ['stray']]
  expect(sectionsByTag(items, tags => tags, vocabulary)).toEqual([
    { tag: 'rook', items: [['endgame', 'rook']] },
    { tag: 'endgame', items: [['endgame']] },
    { tag: 'stray', items: [['stray']] },
    { tag: '', items: [[]] },
  ])
})

it('keeps the order the tags were dragged into, with the tags nothing carries after them', () => {
  const tag = (id: string) => ({ id, name: id })
  const vocabulary = ['white', 'unused', 'endgame', 'rook'].map(tag)
  const moved = moveShownTag(vocabulary, ['white', 'endgame', 'rook'], 'rook', 0)
  expect(moved.map(entry => entry.id)).toEqual(['rook', 'white', 'endgame', 'unused'])

  // read back beside a tag added since, and one that was removed
  const order = ['gone', ...moved.map(entry => entry.id)]
  expect(inTagOrder([tag('new'), ...vocabulary], order).map(entry => entry.id)).toEqual([
    'rook', 'white', 'endgame', 'unused', 'new',
  ])
  expect(inTagOrder(vocabulary, undefined)).toBe(vocabulary)
})
