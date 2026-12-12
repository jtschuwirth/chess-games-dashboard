import { describe, expect, it } from 'vitest'
import { classifyMove } from './analysis'
import { alignClocks, parseControlInput, timeControlKey } from './clocks'
import { DEFAULT_FILTERS, readFilters, writeFilters, type Filters } from './dashboard-filters'
import { normalizePlan, planBody } from './plan'
import { withLine } from './review'
import { DEFAULT_SETTINGS } from './settings'
import { parseUsername } from './providers/shared'
import type { StudyPlan } from '@/types/chess'

/** The rules CLAUDE.md says have broken before, each pinned by one case. */

describe('move grading', () => {
  const grade = (before: number, after: number) =>
    classifyMove(before, after, false, DEFAULT_SETTINGS)

  it('does not mark a move that stays winning, whatever it cost', () => {
    expect(grade(900, 350)).not.toMatch(/^\?\??$/)
  })

  it('does not mark jitter across a band edge', () => {
    expect(grade(101, 99)).toBe('!')
  })

  it('marks a fall from winning to level as a blunder', () => {
    expect(grade(400, 0)).toBe('??')
  })
})

describe('dashboard filters in the address', () => {
  const roundTrip = (filters: Filters) =>
    readFilters(new URLSearchParams(writeFilters(filters).slice(1)))

  it('reads back every source it can write, uploads included', () => {
    for (const source of ['chesscom', 'lichess', 'upload'] as const) {
      expect(roundTrip({ ...DEFAULT_FILTERS, source }).source).toBe(source)
    }
  })

  it('round-trips a full slice', () => {
    const filters: Filters = {
      ...DEFAULT_FILTERS,
      color: 'black',
      timeControls: ['180+2', '600+0'],
      since: DEFAULT_FILTERS.since,
      minRating: 1200,
      mistakes: 'blunder',
      reviewed: 'no',
      tag: 'hung a piece',
    }
    expect(roundTrip(filters)).toEqual(filters)
  })

  it('does not take a prototype key for a site', () => {
    expect(readFilters(new URLSearchParams('source=toString')).source).toBe('both')
  })
})

describe('clocks', () => {
  it('drops the extra lichess reading from the end, not the front', () => {
    expect(alignClocks([180, 179, 178, 177], 3)).toEqual([180, 179, 178])
  })

  it('reads a control as it is spoken, in minutes', () => {
    expect(parseControlInput('30+30')).toBe('1800+30')
    expect(parseControlInput('30')).toBe('1800+0')
    expect(parseControlInput('fast')).toBeNull()
  })

  it('makes chess.com and lichess controls one key', () => {
    expect(timeControlKey('600')).toBe(timeControlKey('600+0'))
  })
})

describe('plan body', () => {
  it('never holds an array directly inside an array, which Firestore refuses', () => {
    // the old template shape, a bare list per weekday, as a device draft may still hold it
    const plan = normalizePlan({
      id: 'p',
      name: 'Plan',
      startDate: '2026-01-05',
      weeks: [],
      createdAt: 0,
      template: [[{ text: 'Two rapid games', target: 2, done: 0 }]],
    } as unknown as StudyPlan)

    const nested = (value: unknown, parentIsArray = false): boolean =>
      Array.isArray(value)
        ? parentIsArray || value.some(item => nested(item, true))
        : value !== null && typeof value === 'object'
          ? Object.values(value).some(item => nested(item, false))
          : false

    expect(nested(planBody(plan))).toBe(false)
  })
})

describe('provider usernames', () => {
  it('refuses anything that could leave the path segment', () => {
    expect(() => parseUsername('../admin')).toThrow()
    expect(parseUsername(' magnus ')).toBe('magnus')
  })
})

describe('a line added to a write-up', () => {
  const row = (input: string, rejected = false) => ({ input, why: 'because', rejected })

  it('fills the empty row before adding one', () => {
    expect(withLine([{ input: '', why: '' }], 'Kf5 Kc5')).toEqual([
      { input: 'Kf5 Kc5', why: '', rejected: false },
    ])
    expect(withLine([row('Nf3')], 'Kf5')).toHaveLength(2)
  })

  it('changes the kind of a line already there, and keeps its reason', () => {
    expect(withLine([row('45. Kf5 Kc5')], 'Kf5 Kc5', true)).toEqual([row('45. Kf5 Kc5', true)])
  })
})
