import { describe, expect, it } from 'vitest'
import { hasReview, isStarOnly, missingFrom } from './review'
import type { GameRecord, ReviewedMistake } from '@/types/chess'
import { matchesDrill, NO_DRILL_FILTER, readDrillFilter, writeDrillFilter, type DrillCard } from './drill'

const card = (moveNumber: number, from: DrillCard['from'] = 'game') => ({ from, moveNumber }) as DrillCard

describe('the Played in row', () => {
  const endgame = { ...NO_DRILL_FILTER, phases: ['51+'] }

  it('keeps only the moves played in the phase, and drops a sheet position', () => {
    expect([card(60), card(51), card(50), card(60, 'exercise')].map(c => matchesDrill(c, endgame))).toEqual([
      true,
      true,
      false,
      false,
    ])
  })

  it('travels in the path as `played`, beside the dashboard`s `phase`, and drops a label no phase has', () => {
    expect(writeDrillFilter(endgame)).toEqual({ played: '51+' })
    const query = new URLSearchParams({ ...writeDrillFilter({ ...endgame, phases: ['51+', 'nope'] }), phase: '11-15' })
    expect(readDrillFilter(new URLSearchParams(query.toString())).phases).toEqual(['51+'])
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
    expect(hasReview(game([bare]))).toBe(false)
    expect(hasReview(game([{ ...bare, cause: 'hung the knight', tags: ['hung a piece'] }]))).toBe(true)
  })
})
