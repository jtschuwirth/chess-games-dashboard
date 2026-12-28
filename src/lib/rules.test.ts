import { describe, expect, it } from 'vitest'
import { classifyMove } from './analysis'
import { alignClocks, parseControlInput, timeControlKey } from './clocks'
import { DEFAULT_FILTERS, readFilters, writeFilters, type Filters } from './dashboard-filters'
import { normalizePlan, planBody } from './plan'
import { gameWritten, howWritten, noteHasContent, withLine, withoutMove } from './review'
import { DEFAULT_SETTINGS } from './settings'
import { averageDecidingMove, cycleDecider, decidedByPhase, decidingPhaseOf } from './shape'
import { matchesCriteria } from './game-filters'
import { parseUsername } from './providers/shared'
import type { GameRecord, StudyPlan } from '@/types/chess'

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
      endedIn: '51+',
      decidedIn: ['16-30', '-clock', '-51+'],
      game: 'lichess_abc123',
      ratingList: 'FIDE rapid',
    }
    expect(roundTrip(filters)).toEqual(filters)
  })

  it('does not take a prototype key for a site', () => {
    expect(readFilters(new URLSearchParams('source=toString')).source).toBe('both')
  })
})

describe('the phase that decided a game', () => {
  /** Sixty moves of yours, level until `turn` and at `after` from that move on. */
  const played = (result: string, turn: number, after: number) =>
    ({
      result,
      color: 'white',
      termination: 'resigned',
      moves: Array(119).fill('e4'),
      analysis: {
        moves: Array.from({ length: 60 }, (_, index) => ({
          ply: index * 2,
          cpBefore: index + 1 > turn ? after : 0,
          cpAfter: index + 1 >= turn ? after : 0,
        })),
      },
    }) as unknown as GameRecord

  it('is where the evaluation turned for good, not where the game ended', () => {
    expect(decidingPhaseOf(played('loss', 20, -600))).toBe('16-30')
    expect(decidingPhaseOf(played('win', 12, 600))).toBe('11-15')
  })

  it('is the end when the board was still sending the point elsewhere', () => {
    expect(decidingPhaseOf(played('loss', 12, 600))).toBe('51+')
  })

  it('files a game under the clock only where time changed the result', () => {
    const flagged = { ...played('loss', 20, 600), source: 'chesscom', termination: 'timeout' } as GameRecord
    // flagged too, but already lost on the board: move 20 decided it
    const lost = { ...played('loss', 20, -600), source: 'chesscom', termination: 'timeout' } as GameRecord
    const kept = (decidedIn: string[]) =>
      [flagged, lost].filter(game => matchesCriteria(game, { ...DEFAULT_FILTERS, decidedIn }))

    expect(decidingPhaseOf(flagged)).toBe('clock')
    expect(decidingPhaseOf(lost)).toBe('16-30')
    expect(kept(['clock'])).toEqual([flagged])
    expect(kept(['-clock'])).toEqual([lost])
    expect(kept(['clock', '16-30'])).toEqual([flagged, lost])
    // the clock decided that one, not a move
    expect(averageDecidingMove([flagged, lost])).toBe(20)
    expect(averageDecidingMove([flagged])).toBeNull()
  })

  it('goes with, without and back to either on three presses', () => {
    const once = cycleDecider(['51+'], '16-30')
    expect(once).toEqual(['51+', '16-30'])
    expect(cycleDecider(once, '16-30')).toEqual(['51+', '-16-30'])
    expect(cycleDecider(['51+', '-16-30'], '16-30')).toEqual(['51+'])
  })

  it('counts results by phase and leaves out games with no analysis', () => {
    const unseen = { result: 'loss', moves: [] } as unknown as GameRecord
    const counts = decidedByPhase([played('loss', 20, -600), played('win', 20, 600), unseen])
    expect([...counts.keys()]).toEqual(['16-30'])
    expect(counts.get('16-30')).toMatchObject({ total: 2, wins: 1, losses: 1 })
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

describe('a move taken out of a line', () => {
  const rows = [{ input: 'a3 Nc6 Be3' }, { input: 'Be3' }]
  const lineOf = (input: string) => input.split(' ')

  it('takes what follows it, and the whole line when it is the first move', () => {
    expect(withoutMove(rows, ['a3', 'Nc6'], lineOf)).toEqual([{ input: 'a3' }, { input: 'Be3' }])
    expect(withoutMove(rows, ['a3'], lineOf)).toEqual([{ input: 'Be3' }])
    expect(withoutMove(rows, ['Nc6'], lineOf)).toEqual(rows)
  })
})

describe('how much of a move is written', () => {
  const read = (a: boolean, b: boolean, tags = true, line = false) =>
    howWritten([['Why?', a], ['What?', b]], { tags, line })

  it('tells a full write-up from a started one and from tags alone', () => {
    expect(read(true, true)).toEqual({ label: 'Written up', full: true, missing: [] })
    expect(read(true, false)).toEqual({ label: '1 of 2 answered', full: false, missing: ['What?'] })
    expect(read(false, false).label).toBe('Tags only')
    expect(read(false, false, true, true).label).toBe('Tags and a line')
    expect(read(false, false, false).label).toBe('Empty')
  })

  it('reads a whole game by its best written move', () => {
    const entry = { ply: 10, san: 'Nf3', moveNumber: 6, cause: '', signal: '', betterMoves: [], tags: ['fork'], unreasonable: false }
    const game = (mistakes: object[], notes = '') =>
      gameWritten({ color: 'white', review: { reviewedAt: 0, mistakes, notes } } as unknown as GameRecord)

    expect(game([])).toBeNull()
    expect(game([entry])?.label).toBe('Tags only')
    expect(game([{ ...entry, cause: 'loses a piece' }])?.label).toBe('Part written')
    expect(game([], 'A clean game')?.label).toBe('Note only')
    expect(game([entry, { ...entry, ply: 12, intent: 'a', cause: 'b', signal: 'c' }])).toEqual({
      label: 'Written up',
      full: true,
      detail: '1 written up, 1 without text',
    })
  })
})

describe('a note on a move', () => {
  const empty = { ply: 30, san: 'Be3', moveNumber: 16, note: '', tags: [], alternatives: [], cpBefore: 60, cpAfter: -10 }

  it('is kept for a verdict on the plan alone, and dropped when nothing is on it', () => {
    expect(noteHasContent(empty)).toBe(false)
    expect(noteHasContent({ ...empty, hindsight: '  ' })).toBe(false)
    expect(noteHasContent({ ...empty, hindsight: 'The attack had run out' })).toBe(true)
    expect(noteHasContent({ ...empty, outcome: 'other' })).toBe(true)
  })
})
