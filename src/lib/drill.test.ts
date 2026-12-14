import { describe, expect, it } from 'vitest'
import { hasReview, isBlank } from './review'
import type { GameRecord, ReviewedMistake } from '@/types/chess'
import {
  buildDrillCards,
  buildExerciseCards,
  matchesDrill,
  matchesRecord,
  readRecordFilter,
  readExerciseFilter,
  writeExerciseFilter,
} from './drill'
import { NO_MISTAKE_FILTER, gameFacts, readMoveFilter, writeMoveFilter } from './mistakes'
import { normalizeExercise, withExerciseTags } from './exercise'
import { NO_TAG } from './mistakes'
import type { ExerciseGuide } from '@/types/chess'

const entry = (ply: number, extra: Partial<ReviewedMistake>) =>
  ({
    ply, san: '', moveNumber: Math.floor(ply / 2) + 1, intent: '', cause: '', signal: '',
    betterMoves: [], tags: [], unreasonable: false, cpBefore: 0, cpAfter: 0, ...extra,
  }) as ReviewedMistake

describe('the moves filter, asked of the drill', () => {
  const moves = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4', 'Nxe5', 'Qg5']
  const game = {
    id: 'g', color: 'white', moves, result: 'loss', clocks: null, opponent: 'x', playedAt: 0, url: '',
    analysis: {
      depth: 21,
      moves: [
        { ply: 6, san: 'Nxe5', moveNumber: 4, tag: '??', cpBefore: 50, cpAfter: -400, cpLoss: 450 },
      ],
    },
    review: {
      notes: '',
      mistakes: [
        entry(2, { san: 'Nf3', cause: 'too slow', tags: ['drifted'] }),
        entry(4, { san: 'Bc4', starred: true }),
        entry(6, { san: 'Nxe5', unreasonable: true }),
      ],
    },
  } as unknown as GameRecord
  const cards = buildDrillCards([game])
  const plies = (filter: typeof NO_MISTAKE_FILTER) =>
    cards.filter(card => matchesDrill(card, filter)).map(card => card.ply)

  it('deals every move written up, starred or marked, and narrows by each yes-or-no row', () => {
    expect(plies(NO_MISTAKE_FILTER)).toEqual([2, 4, 6])
    expect(plies({ ...NO_MISTAKE_FILTER, reviewed: 'yes' })).toEqual([2, 6])
    expect(plies({ ...NO_MISTAKE_FILTER, starred: 'yes' })).toEqual([4])
    expect(plies({ ...NO_MISTAKE_FILTER, hard: 'no' })).toEqual([2, 4])
    expect(plies({ ...NO_MISTAKE_FILTER, marks: ['??'], pieces: ['n'] })).toEqual([6])
    expect(plies({ ...NO_MISTAKE_FILTER, tags: ['drifted'] })).toEqual([2])
    expect(plies({ ...NO_MISTAKE_FILTER, board: ['q', 'p'] })).toEqual([2, 4, 6])
    expect(plies({ ...NO_MISTAKE_FILTER, board: ['q', '-r'] })).toEqual([])
    expect(plies({ ...NO_MISTAKE_FILTER, tags: ['-'] })).toEqual([4, 6])
    expect(plies({ ...NO_MISTAKE_FILTER, tags: ['drifted', '-'] })).toEqual([2, 4, 6])
  })

  it('travels in the path, and drops what no row holds', () => {
    const filter = { ...NO_MISTAKE_FILTER, starred: 'no' as const, pieces: ['q' as const], board: ['r', '-q'], phases: ['51+', '12-20'], tags: ['hung a piece', '-'] }
    const query = new URLSearchParams({ ...writeMoveFilter(filter), piece: 'q,z', phase: '11-15' })
    expect(readMoveFilter(new URLSearchParams(query.toString()))).toEqual(filter)
  })
})

describe('the record filter', () => {
  const stat = (correct: number, attempts: number, lastCorrect: boolean) =>
    ({ correct, attempts, lastCorrect, lastAt: 0 })

  it('reads a position by your own tries, and takes any of the states picked', () => {
    expect(matchesRecord(null, [])).toBe(true)
    expect(matchesRecord(null, ['new'])).toBe(true)
    expect(matchesRecord(null, ['seen', 'missed', 'often', 'found'])).toBe(false)
    expect(matchesRecord(stat(1, 1, true), ['new', 'missed', 'often'])).toBe(false)
    expect(matchesRecord(stat(1, 1, true), ['new', 'found'])).toBe(true)
    // right in the end, wrong half the time
    expect(matchesRecord(stat(1, 2, true), ['often'])).toBe(true)
    expect(matchesRecord(stat(3, 4, false), ['often'])).toBe(false)
    expect(matchesRecord(stat(3, 4, false), ['missed'])).toBe(true)
  })

  it('drops an unknown state from the address', () => {
    expect(readRecordFilter(new URLSearchParams('record=often,toString,new'))).toEqual(['new', 'often'])
  })
})

describe('the exercise filter', () => {
  const exercise = (id: string, solved: boolean) =>
    ({ id, solved, line: { pgn: '1. e4', moves: ['e4'], title: '', note: '', startPly: 0 } })
  const guides = [
    { id: 'a', name: 'A', starred: true, exercises: [exercise('1', true), exercise('2', false)] },
    { id: 'b', name: 'B', exercises: [exercise('3', true)] },
  ] as unknown as ExerciseGuide[]
  const keys = (sheet: 'any' | 'yes' | 'no', solved: 'any' | 'yes' | 'no') =>
    buildExerciseCards(guides, { sheet, solved, tags: [] }).map(card => card.key)

  it('narrows by the sheet star and by the tick', () => {
    expect(keys('any', 'yes')).toEqual(['a:1', 'b:3'])
    expect(keys('yes', 'any')).toEqual(['a:1', 'a:2'])
    expect(keys('no', 'no')).toEqual([])
    expect(readExerciseFilter(new URLSearchParams(writeExerciseFilter({ sheet: 'yes', solved: 'any', tags: ['fork', 'pin'] }))))
      .toEqual({ sheet: 'yes', solved: 'any', tags: ['fork', 'pin'] })
  })

  it('narrows by any of the tags, and by having none', () => {
    const sheet = [
      { id: 'a', name: 'A', exercises: [
        { ...exercise('1', true), tags: ['fork', 'pin'] },
        { ...exercise('2', true), tags: ['pin'] },
        exercise('3', true),
      ] },
    ] as unknown as ExerciseGuide[]
    const about = (...tags: string[]) =>
      buildExerciseCards(sheet, { sheet: 'any', solved: 'yes', tags }).map(card => card.key)
    expect(about('fork')).toEqual(['a:1'])
    expect(about('fork', 'pin')).toEqual(['a:1', 'a:2'])
    expect(about(NO_TAG)).toEqual(['a:3'])
  })

  it('stores no tags field at all once the last one is taken off', () => {
    const one = normalizeExercise({ ...exercise('1', true), tags: ['fork', 7] })!
    expect(one.tags).toEqual(['fork'])
    expect('tags' in withExerciseTags(one, [])).toBe(false)
  })
})

describe('a move starred with nothing written', () => {
  const bare = {
    ply: 20, san: 'Nf3', moveNumber: 11, intent: '', cause: '', signal: '', betterMoves: [], tags: [],
    unreasonable: false, starred: true, cpBefore: 50, cpAfter: -200,
  } as ReviewedMistake
  const game = (mistakes: ReviewedMistake[]) =>
    ({ review: { mistakes, notes: '' } }) as unknown as GameRecord

  it('is not a review until any one field is written', () => {
    expect(isBlank(bare)).toBe(true)
    expect(isBlank({ ...bare, starred: false })).toBe(true)
    expect(hasReview(game([bare]))).toBe(false)
    expect(hasReview(game([{ ...bare, starred: false }]))).toBe(false)

    const partial: Partial<ReviewedMistake>[] = [
      { intent: 'attack' },
      { cause: 'hung the knight' },
      { signal: 'count the defenders' },
      { tags: ['fork'] },
      { studyIds: ['s1'] },
      { betterMoves: [{ line: ['Nd4'], why: '' }] },
      { betterMoves: [{ line: [], why: 'keep the tension' }] },
    ]
    for (const one of partial) expect(hasReview(game([{ ...bare, ...one }]))).toBe(true)
  })
})

describe('the tags a move carries', () => {
  it('reads a repeat as its entry, and adds the tags on a move note', () => {
    const game = {
      color: 'white', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'], clocks: null, result: 'win',
      review: {
        notes: '',
        mistakes: [
          { ply: 0, san: 'e4', moveNumber: 1, intent: '', cause: '', signal: '', betterMoves: [],
            tags: ['fork'], unreasonable: false, repeats: [{ ply: 4, san: 'Bc4', moveNumber: 3 }],
            cpBefore: 0, cpAfter: 0 },
        ],
        moveNotes: [{ ply: 2, san: 'Nf3', moveNumber: 2, note: '', tags: ['back rank'], alternatives: [] }],
      },
    } as unknown as GameRecord
    const facts = gameFacts(game)
    expect(facts(0, 'e4', '??', 0).tags).toEqual(['fork'])
    expect(facts(4, 'Bc4', '??', 0).tags).toEqual(['fork'])
    expect(facts(2, 'Nf3', '??', 0).tags).toEqual(['back rank'])
  })
})
