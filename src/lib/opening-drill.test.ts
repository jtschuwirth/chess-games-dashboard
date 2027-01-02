import { describe, expect, it } from 'vitest'
import { shuffleByWeight } from './drill'
import { gamePositionKeys, normalizeOpening } from './opening'
import {
  alreadyShown,
  cardKey,
  dealLines,
  endOf,
  matchesOpeningFilter,
  NO_OPENING_FILTER,
  openingCards,
  openingWeight,
  readOpeningFilter,
  slipsOf,
  staysInBook,
  toReinforce,
  writeOpeningFilter,
} from './opening-drill'
import { addLine, readGame, type Book, type Repertoire } from './repertoire'
import type { Color, DrillStat, GameRecord, OpeningLine } from '@/types/chess'

const sans = (line: string) => line.split(' ')
const book = (...lines: string[]): Book => lines.reduce((out, line) => addLine(out, sans(line)), {} as Book)
const NONE = { white: {}, black: {} }

const white = book('d4 Nf6 c4 e6 Nc3', 'd4 e6 c4 Nf6', 'd4 d5 c4')
const repertoire: Repertoire = { white, black: book('e4 c6 d4 d5') }
const stat = (correct: number, attempts: number, lastAt = 10, lastCorrect = correct === attempts): DrillStat => ({
  attempts,
  correct,
  lastAt,
  lastCorrect,
})
const game = (id: string, color: Color, line: string, playedAt: number) =>
  ({ id, color, moves: sans(line), playedAt, opponent: id }) as GameRecord
const slips = (games: GameRecord[], from = repertoire) =>
  slipsOf(games, new Map(games.map(one => [one.id, readGame(from[one.color], one, gamePositionKeys(one.moves))!])))

describe('the questions', () => {
  it('asks each position once, only where the move is yours', () => {
    const cards = openingCards(repertoire, [], NONE, new Map())
    expect(cards.map(card => `${card.color} ${card.line.join(' ')}`)).toEqual([
      'white ',
      'white d4 Nf6',
      'white d4 e6',
      'white d4 d5',
      // also reached by 1...e6 2.c4 Nf6, and asked by the first of the two
      'white d4 Nf6 c4 e6',
      'black e4',
      'black e4 c6 d4',
    ])
  })

  it('names the openings it goes through, of that colour alone', () => {
    const line = (id: string, moves: string, color: OpeningLine['color']) =>
      normalizeOpening({ id, name: id, color, moves: sans(moves), fen: '', positionKey: endOf(sans(moves)) } as unknown as OpeningLine)
    const openings = [line('caro', 'e4 c6', 'black'), line('advance', 'e4 c6 d4 d5', 'white')]
    expect(openingCards(repertoire, openings, NONE, new Map()).at(-1)!.openings).toEqual(['caro'])
  })

  it('takes any saved move, and another way into a saved position', () => {
    const at = endOf(sans('d4 Nf6'))
    expect(staysInBook(white, at, 'c4', endOf(sans('d4 Nf6 c4')))).toBe(true)
    expect(staysInBook(white, at, 'Nf3', endOf(sans('d4 Nf6 Nf3')))).toBe(false)
    const meets = book('d4 d5 c4 e6', 'c4 e6 Nf3')
    expect(staysInBook(meets, endOf(sans('c4 e6')), 'd4', endOf(sans('c4 e6 d4')))).toBe(false)
    expect(staysInBook(book('d4 e6 c4', 'c4 e6 Nf3'), endOf(sans('c4 e6')), 'd4', endOf(sans('c4 e6 d4')))).toBe(true)
  })
})

describe('mistakes in games', () => {
  const games = [
    game('old', 'white', 'd4 Nf6 Nf3 d5', 100),
    game('new', 'white', 'd4 Nf6 Bg5 d5', 200),
    game('theirs', 'white', 'd4 f5 c4 e6', 300),
  ]
  const key = cardKey('white', endOf(sans('d4 Nf6')))

  it('are kept by position, the latest first, and theirs are not yours', () => {
    const found = slips(games)
    expect([...found.keys()]).toEqual([key])
    expect(found.get(key)!.map(slip => [slip.gameId, slip.san, slip.ply])).toEqual([
      ['new', 'Bg5', 2],
      ['old', 'Nf3', 2],
    ])
  })

  it('ask for the move until it is found after the latest of them', () => {
    const of = (record: DrillStat | null) => ({ slips: slips(games).get(key)!, stat: record })
    expect(toReinforce(of(null))).toBe(true)
    expect(toReinforce(of(stat(3, 3, 150)))).toBe(true)
    expect(toReinforce(of(stat(1, 2, 250, false)))).toBe(true)
    expect(toReinforce(of(stat(1, 1, 250)))).toBe(false)
    expect(toReinforce({ slips: [], stat: null })).toBe(false)
  })

  it('come up first, then what was never shown or keeps going wrong', () => {
    const [card] = openingCards(repertoire, [], NONE, new Map())
    const cards = [
      { ...card, key: 'slip', slips: slips(games).get(key)! },
      { ...card, key: 'new' },
      { ...card, key: 'known', stat: stat(9, 9) },
    ]
    const first = { slip: 0, new: 0, known: 0 }
    for (let seed = 1; seed <= 600; seed++) first[shuffleByWeight(cards, seed, openingWeight)[0].key as 'new']++
    expect(first.slip).toBeGreaterThan(first.new)
    expect(first.new).toBeGreaterThan(first.known * 4)
    expect(first.known).toBeGreaterThan(0)
  })
})

describe('the order', () => {
  const deep = { white: book('d4 d5 c4 e6 Nc3 Nf6 Bg5', 'd4 d5 c4 c6 Nf3', 'd4 Nf6 c4'), black: {} }
  const cards = openingCards(deep, [], NONE, new Map())
  const lines = (from: typeof cards) => from.map(card => card.line.join(' '))

  it('asks every move once, each after the ones before it on its line', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const dealt = lines(dealLines(cards, seed))
      expect([...dealt].sort()).toEqual(lines(cards).sort())
      for (const [i, line] of dealt.entries()) {
        const above = line.split(' ').slice(0, -2).join(' ')
        if (line) expect(dealt.indexOf(above)).toBeLessThan(i)
      }
      // the first branch is walked to where it ends before another begins
      expect(dealt.slice(0, 2)).toEqual(['', expect.stringMatching(/^d4 (d5|Nf6)$/)])
      if (dealt[1] === 'd4 d5') expect(dealt[2]).toMatch(/^d4 d5 c4 /)
    }
  })

  it('shows a move you always find instead of asking it on the way', () => {
    const known = cards.map(card => (card.line.length === 2 ? { ...card, stat: stat(5, 5) } : card))
    for (let seed = 1; seed <= 50; seed++) {
      const dealt = lines(dealLines(known, seed))
      expect([...dealt].sort()).toEqual(lines(cards).sort())
    }
    expect(lines(dealLines(known, 3)).slice(0, 3)).not.toContain('d4 d5')
  })

  it('carries on from the last answer down the same line, and starts over on another', () => {
    const line = sans('d4 d5 c4 e6')
    expect(alreadyShown(line, { line: sans('d4 d5'), played: 'c4' })).toBe(3)
    expect(alreadyShown(line, { line: sans('d4 d5'), played: null })).toBe(2)
    expect(alreadyShown(line, { line: sans('d4 Nf6'), played: 'c4' })).toBe(0)
    expect(alreadyShown(line, { line: sans('d4 d5 c4 e6 Nc3 Nf6'), played: 'Bg5' })).toBe(0)
    expect(alreadyShown(line, null)).toBe(0)
  })
})

describe('the filter', () => {
  it('goes through the address and back', () => {
    const filter = { record: ['new' as const], slips: 'open' as const, after: { color: 'black' as const, line: ['e4', 'c6'] } }
    expect(readOpeningFilter(new URLSearchParams(writeOpeningFilter(filter)))).toEqual(filter)
    expect(readOpeningFilter(new URLSearchParams('slips=x&side=red&line=e4'))).toEqual(NO_OPENING_FILTER)
  })

  it('narrows by record and by what games missed', () => {
    const cards = openingCards(repertoire, [], { white: { [endOf(sans('d4 e6'))]: stat(0, 1) }, black: {} }, new Map())
    const left = (filter: Partial<typeof NO_OPENING_FILTER>) =>
      cards.filter(card => matchesOpeningFilter(card, { ...NO_OPENING_FILTER, ...filter })).length
    expect([left({}), left({ record: ['missed'] }), left({ record: ['new'] }), left({ slips: 'any' })]).toEqual([7, 1, 6, 0])
  })
})
