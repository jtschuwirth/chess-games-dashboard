import { describe, expect, it } from 'vitest'
import { hasReview, isStarOnly, missingFrom } from './review'
import type { GameRecord, ReviewedMistake } from '@/types/chess'
import {
  buildDrillCards,
  buildExerciseCards,
  matchesDrill,
  readExerciseFilter,
  writeExerciseFilter,
} from './drill'
import { NO_MISTAKE_FILTER, gameFacts, readMoveFilter, writeMoveFilter } from './mistakes'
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
    expect(plies({ ...NO_MISTAKE_FILTER, tags: ['-'] })).toEqual([4, 6])
    expect(plies({ ...NO_MISTAKE_FILTER, tags: ['drifted', '-'] })).toEqual([2, 4, 6])
  })

  it('travels in the path, and drops what no row holds', () => {
    const filter = { ...NO_MISTAKE_FILTER, starred: 'no' as const, pieces: ['q' as const], phases: ['51+', '12-20'], tags: ['hung a piece', '-'] }
    const query = new URLSearchParams({ ...writeMoveFilter(filter), piece: 'q,z', phase: '11-15' })
    expect(readMoveFilter(new URLSearchParams(query.toString()))).toEqual(filter)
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
    buildExerciseCards(guides, { sheet, solved }).map(card => card.key)

  it('narrows by the sheet star and by the tick', () => {
    expect(keys('any', 'yes')).toEqual(['a:1', 'b:3'])
    expect(keys('yes', 'any')).toEqual(['a:1', 'a:2'])
    expect(keys('no', 'no')).toEqual([])
    expect(readExerciseFilter(new URLSearchParams(writeExerciseFilter({ sheet: 'yes', solved: 'any' }))))
      .toEqual({ sheet: 'yes', solved: 'any' })
  })
})

describe('a move starred with nothing written', () => {
  const bare = {
    ply: 20, san: 'Nf3', moveNumber: 11, intent: '', cause: '', signal: '', betterMoves: [], tags: [],
    unreasonable: false, starred: true, cpBefore: 50, cpAfter: -200,
  } as ReviewedMistake
  const game = (mistakes: ReviewedMistake[]) =>
    ({ review: { mistakes, notes: '' } }) as unknown as GameRecord

  it('saves without a write-up, and is not a review', () => {
    expect(isStarOnly(bare)).toBe(true)
    expect(missingFrom(bare)).toBeNull()
    expect(missingFrom({ ...bare, starred: false })).not.toBeNull()
    // tags alone are enough as well; tags beside a half-written entry still want the cause
    expect(missingFrom({ ...bare, starred: false, tags: ['fork'] })).toBeNull()
    expect(missingFrom({ ...bare, starred: false, tags: ['fork'], intent: 'attack' })).not.toBeNull()
    // a link alone is enough, and a starred move with a link is not star-only
    expect(missingFrom({ ...bare, starred: false, patternIds: ['p1'] })).toBeNull()
    expect(isStarOnly({ ...bare, studyIds: ['s1'] })).toBe(false)
    expect(hasReview(game([bare]))).toBe(false)
    expect(hasReview(game([{ ...bare, cause: 'hung the knight', tags: ['hung a piece'] }]))).toBe(true)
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
