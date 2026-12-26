import { describe, expect, it } from 'vitest'
import { drillGoals, emptyLine, normalizePattern, patternBody, withExampleDrill } from './pattern'
import { matchesPlay, playCardsOf } from './pattern-play'
import { HOLD_MOVES, drillOutcome, fitsGoal, makeMove, reachedGoal, settleWin, startGame } from './practice'
import type { PatternLine, PatternRecord, PracticeGame } from '@/types/chess'

const LUCENA = '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1'
/** White to move, a pawn up, and it is Black who has to hold it. */
const PASSIVE = 'r5k1/8/1R6/6P1/6K1/8/8/8 w - - 0 1'

const at = (startFen: string, over: Partial<PatternLine> = {}): PatternLine => ({ ...emptyLine(), startFen, ...over })
const pattern = (examples: PatternLine[], over: Partial<PatternRecord> = {}) =>
  normalizePattern({ id: 'p', name: 'p', tags: [], conditions: [], examples, openingIds: [], createdAt: 0, ...over })
const tried = (over: Partial<PracticeGame>): PracticeGame => ({
  at: 1, fen: LUCENA, color: 'white', level: 0, control: '', result: 'win', ending: 'claim', moves: [], goal: 'win', ...over,
})

describe('the positions a pattern has to play', () => {
  it('has none until it is marked, then one for each different example', () => {
    expect(playCardsOf(pattern([at(LUCENA)]))).toEqual([])
    const cards = playCardsOf(pattern([at(LUCENA), at(LUCENA), at(PASSIVE)], { drill: 'win' }))
    expect(cards.map(card => card.fen)).toEqual([LUCENA, PASSIVE])
  })

  it('takes the goal of each example, and drills none that has none', () => {
    const mixed = pattern([at(LUCENA, { drill: 'win' }), at(PASSIVE, { drill: 'draw' }), at('8/8/4k3/8/8/4K3/4P3/8 w - - 0 1')])
    expect(playCardsOf(mixed).map(card => card.goal)).toEqual(['win', 'draw'])
    expect(drillGoals(mixed)).toEqual(['win', 'draw'])
  })

  it('hands an old goal on the pattern to its examples, and turning one off sticks', () => {
    const old = pattern([at(LUCENA), at(PASSIVE)], { drill: 'win' })
    expect(old.drill).toBeUndefined()
    const examples = withExampleDrill(old.examples, 1, { drill: undefined })
    expect(examples.map(line => line.drill)).toEqual(['win', undefined])
    // an undefined field would have the whole document refused
    expect(patternBody({ ...old, examples }).examples.map(line => 'drill' in line)).toEqual([true, false])
  })

  it('plays Stockfish until an example says Maia, and keeps that when its goal changes', () => {
    const examples = withExampleDrill(pattern([at(LUCENA), at(PASSIVE)], { drill: 'win' }).examples, 1, { drillBot: 'maia' })
    expect(playCardsOf(pattern(examples)).map(card => card.bot)).toEqual(['stockfish', 'maia'])
    expect(withExampleDrill(examples, 'all', { drill: 'draw' }).map(line => line.drillBot)).toEqual([undefined, 'maia'])
    expect('drillBot' in withExampleDrill(examples, 1, { drillBot: undefined })[1]).toBe(false)
  })

  it('gives you the weaker side of a draw, unless you turned the board', () => {
    const side = (line: PatternLine, drill: 'win' | 'draw') => playCardsOf(pattern([line], { drill }))[0].color
    expect(side(at(PASSIVE), 'draw')).toBe('black')
    expect(side(at(PASSIVE), 'win')).toBe('white')
    expect(side(at(PASSIVE, { orientation: 'white' }), 'draw')).toBe('white')
  })

  it('opens a game on the move it is marked at', () => {
    const line = { ...emptyLine(), pgn: '1. e4 e5 2. Nf3', moves: ['e4', 'e5', 'Nf3'], startPly: 3 }
    const [card] = playCardsOf(pattern([line], { drill: 'win' }))
    expect(card.before).toHaveLength(3)
    expect(card.color).toBe('black')
  })

  it('counts the first tries only', () => {
    const practice = {
      1: tried({ at: 1, result: 'draw', ending: 'adjudication' }),
      2: tried({ at: 2, goal: undefined }),
      3: tried({ at: 3 }),
    }
    const [card] = playCardsOf(pattern([at(LUCENA)], { drill: 'win', practice }))
    expect(card.stat).toEqual({ attempts: 2, correct: 1, lastAt: 3, lastCorrect: true })
    const all = { goal: null, patterns: [], tags: [], record: [] }
    expect(matchesPlay(card, { ...all, goal: 'win', patterns: ['p'] })).toBe(true)
    expect(matchesPlay(card, { ...all, goal: 'draw' })).toBe(false)
  })
})

describe('how a drilled position ends', () => {
  const game = startGame(LUCENA, 'white', '', 0)
  const long = { ...game, sans: Array<string>(HOLD_MOVES * 2).fill('Ka1') }

  it('is missed once a win has gone, or a draw is lost', () => {
    expect(drillOutcome('win', 'winning', 'better', game)).toBeNull()
    expect(drillOutcome('win', 'winning', 'level', game)).toBe('draw')
    expect(drillOutcome('draw', 'worse', 'losing', long)).toBe('loss')
    expect(reachedGoal('win', 'draw')).toBe(false)
  })

  it('is held after enough moves, and never by a position lost from the start', () => {
    expect(drillOutcome('draw', 'level', 'worse', game)).toBeNull()
    expect(drillOutcome('draw', 'level', 'worse', long)).toBe('draw')
    expect(drillOutcome('draw', 'losing', 'losing', long)).toBeNull()
    expect(fitsGoal('draw', 'worse')).toBe(true)
    expect(fitsGoal('win', 'level')).toBe(false)
  })

  it('is won against a bare king, unless that is where it began', () => {
    const last = '7k/8/8/8/8/8/r7/R5K1 w - - 0 1'
    const taken = makeMove(startGame(last, 'white', '', 0), { from: 'a1', to: 'a2' }, 0)
    const replied = makeMove(taken, { from: 'h8', to: 'g8' }, 0)
    expect(settleWin(taken, 0).over).toBeNull()
    expect(settleWin(replied, 0).over).toEqual({ result: 'win', ending: 'claim' })
    expect(settleWin(startGame('7k/8/8/8/8/8/8/R5K1 w - - 0 1', 'white', '', 0), 0).over).toBeNull()
  })
})
