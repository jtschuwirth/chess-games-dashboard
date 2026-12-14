import { describe, expect, it } from 'vitest'
import { endingOfBoard, endingParts, isEndingKey, parseEnding } from './endgame'
import { NO_MISTAKE_FILTER, matchesMistake, readMoveFilter, writeMoveFilter, type MoveFacts } from './mistakes'

describe('endings', () => {
  it('names an ending one way round whichever side you had, and says which that was', () => {
    expect(endingOfBoard('rp-r')).toMatchObject({ exact: 'rp-r', shape: 'r-r:1', stronger: true })
    expect(endingOfBoard('r-rp')).toMatchObject({ exact: 'rp-r', shape: 'r-r:1', stronger: false })
    expect(endingOfBoard('pp-r')).toMatchObject({ exact: 'r-pp', shape: 'r-:-2', stronger: false })
    expect(endingOfBoard('npp-bpp').exact).toBe('bpp-npp')
    expect(endingOfBoard('rp-rp').stronger).toBeNull()
  })

  it('offers only what is an ending', () => {
    expect(endingOfBoard('qrrbbnnpppppppp-qrrbbnnpppppppp').offered).toEqual({ exact: false, shape: false })
    expect(endingOfBoard('rppp-rppp').offered).toEqual({ exact: false, shape: true })
    expect(endingOfBoard('rb-r').offered).toEqual({ exact: true, shape: false })
    expect(endingOfBoard('-').offered).toEqual({ exact: false, shape: false })
  })

  it('reads one as you would write it', () => {
    for (const text of ['RP v R', 'r+p vs r', 'R vs. PR', 'KRP-KR', 'R+1P v R']) {
      expect(parseEnding(text)?.exact).toBe('rp-r')
    }
    expect(parseEnding('R v 2P')?.exact).toBe('r-pp')
    expect(parseEnding('K+P v K')?.exact).toBe('p-')
    for (const text of ['', 'R', 'R v X', 'K v K', 'R v R v R']) expect(parseEnding(text)).toBeNull()
  })

  it('filters by any ending picked, then by who had the stronger side', () => {
    const fact = (board: string) => ({ ...NO_FACTS, board }) as MoveFacts
    const keeps = (board: string, endings: string[], stronger: 'any' | 'yes' | 'no' = 'any') =>
      matchesMistake(fact(board), { ...NO_MISTAKE_FILTER, endings, stronger })
    expect(keeps('r-rp', ['rp-r'])).toBe(true)
    expect(keeps('r-rp', ['rp-r'], 'yes')).toBe(false)
    expect(keeps('r-rp', ['r-pp', 'rp-r'], 'no')).toBe(true)
    expect(keeps('rppp-rpp', ['rp-r'])).toBe(false)
    expect(keeps('rppp-rpp', ['r-r:1'], 'yes')).toBe(true)
    // which side is stronger is only asked of an ending
    expect(keeps('rppp-rpp', [], 'no')).toBe(true)
  })

  it('travels in the path', () => {
    const filter = { ...NO_MISTAKE_FILTER, endings: ['rp-r', 'p-', 'r-:-2'], stronger: 'no' as const }
    const query = new URLSearchParams(writeMoveFilter(filter))
    expect(readMoveFilter(new URLSearchParams(query.toString()))).toEqual(filter)
    expect(readMoveFilter(new URLSearchParams('endgame=zz,pr-r&stronger=no'))).toEqual(NO_MISTAKE_FILTER)
    expect(isEndingKey('r-:-2')).toBe(true)
    expect(endingParts('r-:-2')).toEqual({ strong: 'r', weak: '', pawns: -2 })
  })
})

const NO_FACTS = {
  tag: null, square: null, piece: null, board: '', phase: null, thinkBand: null, stood: null,
  breadth: null, arc: null, reviewed: false, starred: false, hard: false, tags: [],
}
