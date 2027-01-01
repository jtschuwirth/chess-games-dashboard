import { describe, expect, it } from 'vitest'
import {
  drillBody,
  drillId,
  drillStat,
  drillsFromPatterns,
  exampleDrillIds,
  matchesPosition,
  normalizeDrill,
  originLink,
  withCopiedTags,
} from './drill-position'
import { NO_TAG } from './mistakes'
import { emptyLine, normalizePattern } from './pattern'
import { HOLD_MOVES, drillOutcome, fitsGoal, makeMove, reachedGoal, settleWin, startGame } from './practice'
import type { DrillPosition, PatternLine, PatternRecord, PracticeGame } from '@/types/chess'

const LUCENA = '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1'
/** White to move, a pawn up, and it is Black who has to hold it. */
const PASSIVE = 'r5k1/8/1R6/6P1/6K1/8/8/8 w - - 0 1'

const at = (startFen: string, over: Partial<PatternLine> = {}): PatternLine => ({ ...emptyLine(), startFen, ...over })
const pattern = (examples: PatternLine[], over: Partial<PatternRecord> = {}) =>
  normalizePattern({ id: 'p', name: 'p', tags: [], conditions: [], examples, openingIds: [], createdAt: 0, ...over })
const tried = (over: Partial<PracticeGame>): PracticeGame => ({
  at: 1, fen: LUCENA, color: 'white', level: 0, control: '', result: 'win', ending: 'claim', moves: [], goal: 'win', ...over,
})
const drill = (over: Partial<DrillPosition> = {}): DrillPosition => ({
  id: drillId(LUCENA), name: 'Lucena', fen: LUCENA, before: [], color: 'white', goal: 'win', tags: [], origin: { kind: 'own' }, createdAt: 1, ...over,
})

describe('a drilled position', () => {
  it('is one position however it was reached, and a name a document can have', () => {
    expect(drillId(LUCENA)).toBe(drillId('1K1k4/1P6/8/8/8/8/r7/2R5 w - - 12 60'))
    expect(drillId(LUCENA)).not.toBe(drillId(LUCENA.replace(' w ', ' b ')))
    expect(drillId(LUCENA)).not.toContain('/')
  })

  it('counts the first tries only', () => {
    const practice = {
      1: tried({ at: 1, result: 'draw', ending: 'adjudication' }),
      2: tried({ at: 2, goal: undefined }),
      3: tried({ at: 3 }),
    }
    expect(drillStat({ practice })).toEqual({ attempts: 2, correct: 1, lastAt: 3, lastCorrect: true })
    expect(drillStat({})).toBeNull()
  })

  it('never saves the tries or an undefined field', () => {
    const body = drillBody(drill({ bot: undefined, practice: { 1: tried({}) }, before: Array<string>(20).fill(LUCENA) }))
    expect('practice' in body || 'bot' in body).toBe(false)
    expect(body.before).toHaveLength(8)
  })

  it('is dropped when its board will not read, which is all a late try on a removed one leaves', () => {
    expect(normalizeDrill({ id: 'x', practice: { 1: tried({}) } })).toBeNull()
    expect(normalizeDrill({ ...drill(), origin: { kind: 'exercise', id: 'g' } as never })?.origin).toEqual({ kind: 'own' })
  })

  it('is found by all of the tags picked, by where it is from and by its record', () => {
    const all = { goal: null, from: [], tags: [], record: [] }
    const one = drill({ tags: ['rook'], origin: { kind: 'game', id: 'g', at: 40 } })
    const two = drill({ tags: ['rook', 'mate'], origin: { kind: 'game', id: 'g' } })
    const both = { ...all, tags: ['rook', 'mate'], from: ['game' as const], record: ['new' as const] }
    expect([one, two].map(each => matchesPosition(each, both))).toEqual([false, true])
    expect([one, drill()].map(each => matchesPosition(each, { ...all, tags: [NO_TAG] }))).toEqual([false, true])
    expect(matchesPosition(one, { ...all, from: ['pattern', 'own'] })).toBe(false)
    expect(matchesPosition(one, { ...all, goal: 'draw' })).toBe(false)
    expect(matchesPosition(one, { ...all, goal: 'draw' }, 'goal')).toBe(true)
    expect(originLink(one.origin)?.href).toBe('/games/g?ply=40')
  })
})

it('knows an example by where it opens, and leaves out one that is already over', () => {
  const mated = 'R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1'
  const game = at(PASSIVE, { pgn: '1. Kf5 *', moves: ['Kf5'], startPly: 1 })
  expect(exampleDrillIds(pattern([at(LUCENA), at(mated), game]))).toEqual([
    drillId(LUCENA),
    drillId('r5k1/8/1R6/5KP1/8/8/8/8 b - - 1 1'),
  ])
})

describe('the drills that were on the examples of a pattern', () => {
  it('come over once each, with their goal, opponent, tags and tries', () => {
    const practice = { 1: tried({}), 2: tried({ at: 2, goal: undefined }), 3: tried({ at: 3, fen: PASSIVE, goal: 'draw' }) }
    const moved = drillsFromPatterns([
      pattern([at(LUCENA, { drill: 'win' }), at(LUCENA, { drill: 'draw' }), at(PASSIVE, { drill: 'draw', drillBot: 'maia' }), at('8/8/4k3/8/8/4K3/4P3/8 w - - 0 1')], {
        name: 'Lucena', tags: ['rook'], practice,
      }),
      pattern([at(LUCENA, { drill: 'win' })], { id: 'q', tags: ['bridge'] }),
    ])
    expect(moved.map(one => [one.name, one.goal, one.bot, one.color, one.tags])).toEqual([
      ['Lucena', 'win', undefined, 'white', ['bridge', 'rook']],
      ['Lucena', 'draw', 'maia', 'black', ['rook']],
    ])
    expect(moved.map(one => Object.keys(one.practice!))).toEqual([['1'], ['3']])
    expect(moved[0].origin).toEqual({ kind: 'pattern', id: 'p' })
  })

  it('reads the goal that used to be the whole pattern’s', () => {
    expect(drillsFromPatterns([pattern([at(LUCENA), at(PASSIVE)], { drill: 'win' })])).toHaveLength(2)
    expect(drillsFromPatterns([pattern([at(LUCENA)])])).toEqual([])
  })

  it('gives you the weaker side of a draw, unless you turned the board', () => {
    const side = (line: PatternLine) => drillsFromPatterns([pattern([line])])[0].color
    expect(side(at(PASSIVE, { drill: 'draw' }))).toBe('black')
    expect(side(at(PASSIVE, { drill: 'draw', orientation: 'white' }))).toBe('white')
  })

  it('opens a game on the move it is marked at', () => {
    const line: PatternLine = { ...emptyLine(), pgn: '1. e4 e5 2. Nf3', moves: ['e4', 'e5', 'Nf3'], startPly: 3, drill: 'win' }
    const [one] = drillsFromPatterns([pattern([line])])
    expect(one.before).toHaveLength(3)
    expect(one.color).toBe('black')
  })

  it('bring the tags they use, by the same ids and only once', () => {
    const from = [{ id: 'g', name: 'Endings', tags: [{ id: 'rook', name: 'Rook', patternIds: ['p'] }, { id: 'pawn', name: 'Pawn' }] }]
    const once = withCopiedTags([], from, ['rook'])
    expect(once).toEqual([{ id: 'g', name: 'Endings', tags: [{ id: 'rook', name: 'Rook' }] }])
    expect(withCopiedTags(once, from, ['rook', 'pawn'])[0].tags.map(tag => tag.id)).toEqual(['rook', 'pawn'])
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
