import { describe, expect, it } from 'vitest'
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
