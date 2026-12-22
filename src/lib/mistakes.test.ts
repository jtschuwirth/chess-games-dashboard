import { describe, expect, it } from 'vitest'
import { ANALYSIS_VERSION, ENGINE_DEPTH } from './analysis'
import { faultsByPhase } from './mistakes'
import { DEFAULT_SETTINGS } from './settings'
import type { GameRecord } from '@/types/chess'

const game = (depth: number, moves: [number, string][]) =>
  ({
    analysis: {
      depth,
      version: depth === ENGINE_DEPTH ? ANALYSIS_VERSION : 0,
      moves: moves.map(([moveNumber, tag]) => ({ moveNumber, tag })),
    },
  }) as unknown as GameRecord

describe('faults by phase', () => {
  it('counts every move and marks only the shown faults, skipping shallow analyses', () => {
    const found = faultsByPhase(
      [game(ENGINE_DEPTH, [[2, '!'], [12, '??'], [13, '?!'], [60, '?']]), game(12, [[12, '??']])],
      DEFAULT_SETTINGS,
    )
    expect(found.get('1-4')).toEqual({ moves: 1, marked: 0 })
    expect(found.get('11-15')).toEqual({ moves: 2, marked: 1 })
    expect(found.get('51+')).toEqual({ moves: 1, marked: 1 })
  })
})
