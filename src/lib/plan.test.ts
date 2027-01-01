import { describe, expect, it } from 'vitest'
import { focusOf, withSprintFocus, blankTask, boxStates, exerciseLabel, isDaySettled, missRest, pressBox, moveTask, scoreSummary, normalizePlan, planBody, planWithTemplate, scoreTotals, sprintOf, templateChanged, templateFor, weekProgress, withTaskScore } from './plan'
import { planRecap } from './plan-recap'
import { DEFAULT_FILTERS } from './dashboard-filters'
import { matchesCriteria } from './game-filters'
import { ratingPool } from './rating-change'
import { closingRatings, mergeHistory, poolsFollowed, poolsIn } from './rating-history'
import type { GameRecord, PlanTask, StudyPlan } from '@/types/chess'

const task: PlanTask = { text: '1001 exercises', target: 20, done: 0 }
/** A score of puzzles: so many right, then so many wrong. */
const marks = (right: number, wrong: number) => ({
  results: [...Array(right).fill({ got: 1 }), ...Array(wrong).fill({ got: 0 })],
})

describe('task scores', () => {
  it('counts the task along and clears a not done', () => {
    const scored = withTaskScore({ ...task, missed: [0, 1] }, marks(14, 4))
    expect(scoreSummary(scored.score)).toMatchObject({ got: 14, of: 18 })
    expect(scored.done).toBe(18)
    expect(scored.missed).toBeUndefined()
  })

  it('never counts past the target, and an empty score is no score', () => {
    expect(withTaskScore({ ...task, target: 1 }, marks(18, 4)).done).toBe(1)
    expect('score' in withTaskScore(task, { results: [{}, {}] })).toBe(false)
    // the old shape of two typed counts was never used, and reads as nothing
    expect('score' in withTaskScore(task, { right: 3, wrong: 1 } as never)).toBe(false)
  })

  it('is this day’s, so a new week starts without it', () => {
    expect(blankTask(withTaskScore(task, marks(1, 1))).score).toBeUndefined()
  })
})

describe('the boxes of a task', () => {
  const two: PlanTask = { text: 'play rapid games', target: 2, done: 0 }
  const five: PlanTask = { ...two, target: 5 }

  it('can say one was done and another was not', () => {
    const one = missRest(pressBox(two, 0))
    expect(one).toMatchObject({ done: 1, missed: [1] })
    expect(isDaySettled({ note: '', tasks: [one] })).toBe(true)
    expect(isDaySettled({ note: '', tasks: [pressBox(two, 0)] })).toBe(false)
  })

  it('goes done, not done, open, and leaves the other marks where they are', () => {
    const all = pressBox(five, 4)
    expect(all.done).toBe(5)
    const gap = pressBox(all, 1)
    expect(boxStates(gap)).toEqual(['done', 'missed', 'done', 'done', 'done'])
    expect(pressBox(gap, 1)).toEqual(all)
    expect(boxStates(pressBox(pressBox(all, 4), 4))).toEqual(['done', 'done', 'done', 'done', 'open'])
  })

  it('reads a whole task marked not done the old way', () => {
    const old = { ...two, missed: true } as unknown as PlanTask
    const plan = { id: 'p', name: '', startDate: 0, createdAt: 0, weeks: [{ name: '', days: [{ note: '', tasks: [old] }] }] }
    expect(normalizePlan(plan).weeks[0].days[0].tasks[0]).toEqual({ ...two, missed: [0, 1] })
  })
})

describe('the plan brief', () => {
  const plan: StudyPlan = {
    id: 'p',
    name: 'Plan',
    startDate: new Date(2027, 0, 4).getTime(),
    createdAt: 0,
    goals: ['Endgames', '', '  '],
    references: [{ title: 'Silman', url: '' }, { title: '' }],
    weeks: [
      {
        name: '',
        days: [
          { note: '', tasks: [withTaskScore(task, { first: 121, ...marks(15, 5) })] },
          { note: '', tasks: [withTaskScore({ ...task, text: '1001  Exercises' }, marks(18, 0))] },
        ],
      },
    ],
  }

  it('writes no empties and nothing undefined', () => {
    const body = planBody(plan)
    expect(body.goals).toEqual(['Endgames'])
    expect(body.references).toEqual([{ title: 'Silman' }])
    expect('pools' in body).toBe(false)
    expect(JSON.stringify(body)).toBe(JSON.stringify(JSON.parse(JSON.stringify(body))))
    expect(scoreSummary(normalizePlan({ ...plan, ...body }).weeks[0].days[0].tasks[0].score)?.wrong).toEqual([
      '136', '137', '138', '139', '140',
    ])
  })

  it('adds scores up by the task’s words', () => {
    const [total] = scoreTotals(plan)
    expect(total).toMatchObject({ got: 33, of: 38 })
    expect(total.review).toHaveLength(1)
  })
})

describe('the OTB pools', () => {
  it('reads uploaded classical games, and a plan can follow only some pools', () => {
    const game = {
      source: 'upload',
      timeClass: 'classical',
      userRating: 1650,
      opponentIsBot: false,
      playedAt: new Date(2026, 2, 1, 12).getTime(),
    } as GameRecord
    expect(Object.values(closingRatings([game]))[0]).toEqual({ 'upload:classical': 1650 })
    expect(poolsFollowed(['upload:classical'], {}).map(pool => pool.id)).toEqual(['upload:classical'])
    expect(poolsFollowed(undefined, {}).length).toBeGreaterThan(1)
  })

  it('keeps each rating list apart, and moves a game out of the pool it was in', () => {
    const at = (id: string, userRating: number, ratingList?: string) =>
      ({
        id,
        source: 'upload',
        timeClass: 'rapid',
        userRating,
        ratingChange: 5,
        opponentIsBot: false,
        playedAt: new Date(2026, 2, 1, 12).getTime(),
        ...(ratingList && { ratingList }),
      }) as GameRecord
    const fide = at('a', 1650, 'FIDE rapid')
    const chile = at('b', 1800, 'Chile')
    const history = mergeHistory(
      { '2026-03-01': { 'upload:classical': 1650, 'chesscom:rapid': 1500 }, '2026-02-01': { 'upload:classical': 1640 } },
      closingRatings([fide, chile, at('c', 0, 'USCF')]),
    )
    expect(history).toEqual({
      '2026-03-01': { 'chesscom:rapid': 1500, 'upload:FIDE rapid': 1650, 'upload:Chile': 1800 },
    })
    expect(poolsIn(history).slice(-2).map(pool => pool.label)).toEqual(['Chile', 'FIDE rapid'])
    expect(ratingPool([fide, chile])).toBeNull()
    expect(ratingPool([fide, { ...fide, timeClass: 'classical' }])?.id).toBe('upload:FIDE rapid')
    expect(matchesCriteria(fide, { ...DEFAULT_FILTERS, ratingList: 'FIDE rapid' })).toBe(true)
    expect(matchesCriteria(chile, { ...DEFAULT_FILTERS, ratingList: 'none' })).toBe(false)
    expect(matchesCriteria(at('d', 1), { ...DEFAULT_FILTERS, ratingList: 'none' })).toBe(true)
  })
})

describe('kinds of week', () => {
  const day = (text: string) => ({ tasks: [{ text, target: 1, done: 0 }] })
  const days = (text: string) => Array.from({ length: 7 }, () => day(text))
  const empty = () => ({ note: '', tasks: [] })
  const plan = normalizePlan({
    id: 'p',
    name: 'Sprints',
    startDate: 0,
    createdAt: 0,
    template: days('normal'),
    weekTemplates: [{ id: 'review', name: 'Review week', color: 'sky', days: days('review') }],
    sprintWeeks: 4,
    weeks: [
      { name: '', days: Array.from({ length: 7 }, empty) },
      { name: '', days: Array.from({ length: 7 }, empty), template: 'review' },
      { name: '', days: Array.from({ length: 7 }, empty), template: 'gone' },
    ],
  } as StudyPlan)

  it('shows each week through its own template, and a deleted one through the normal week', () => {
    expect(templateFor(plan, 0, 0)[0].text).toBe('normal')
    expect(templateFor(plan, 0, 1)[0].text).toBe('review')
    expect(templateFor(plan, 0, 2)[0].text).toBe('normal')
    expect(templateFor(plan, 0)[0].text).toBe('normal')
  })

  it('carries the kinds, the weeks naming them and the sprint length through a save', () => {
    const body = planBody(plan)
    expect(body.weekTemplates?.[0].name).toBe('Review week')
    expect(body.weeks[1].template).toBe('review')
    expect('template' in body.weeks[0]).toBe(false)
    expect(body.sprintWeeks).toBe(4)
    expect(JSON.stringify(body)).not.toContain('undefined')
    expect(sprintOf(plan, 3)).toBe(0)
    expect(sprintOf(plan, 4)).toBe(1)
  })

  it('drops a sprint length it cannot use', () => {
    expect(normalizePlan({ ...plan, sprintWeeks: 1 }).sprintWeeks).toBeUndefined()
    expect(normalizePlan({ ...plan, sprintWeeks: 'x' as unknown as number }).sprintWeeks).toBeUndefined()
  })

  it('saves the kinds with the template, and counts them as a change', () => {
    const stored = planBody({ ...plan, weekTemplates: undefined })
    expect(templateChanged(plan, stored)).toBe(true)
    expect(planWithTemplate(stored, plan).weekTemplates?.[0].id).toBe('review')
  })

  it('counts what the template asks of a day nobody has touched', () => {
    const asked = (week: number) =>
      plan.weeks[week].days.reduce((sum, _, day) => sum + templateFor(plan, day, week).reduce((n, t) => n + t.target, 0), 0)
    expect(weekProgress(plan, 1)).toEqual({ done: 0, total: asked(1) })
    expect(asked(1)).toBeGreaterThan(0)
  })

  it('drags a task out of a review week as the review week drew it', () => {
    const moved = moveTask(plan, { week: 1, day: 0, index: 0 }, { week: 0, day: 0, index: 0 })
    expect(moved.weeks[0].days[0].tasks.map(t => t.text)).toEqual(['review', 'normal'])
    expect(moved.weeks[1].days[0].tasks).toEqual([])
  })
})

describe('scores by exercise', () => {
  const task = { text: 'Yusupov test', target: 4, done: 0 }

  it('marks each exercise, worth 1 unless it says otherwise, and lists the wrong ones by number', () => {
    const scored = withTaskScore(task, {
      first: 121,
      results: [{ got: 1 }, { got: 0 }, { of: 3, got: 2 }, {}],
    })
    expect(scored.score?.first).toBe(121)
    expect(scored.done).toBe(3)
    expect(scoreSummary(scored.score)).toEqual({ marked: 3, got: 3, of: 5, wrong: ['122', '123 (2/3)'] })
    expect(exerciseLabel(scored.score, 3)).toBe('124')
  })

  it('never scores past what an exercise is worth, and drops trailing unmarked ones', () => {
    const scored = withTaskScore(task, { results: [{ got: 5 }, {}, {}] })
    expect(scored.score?.results).toEqual([{ got: 1 }])
    expect('score' in withTaskScore(task, { results: [{}, {}] })).toBe(false)
  })

})

describe('the recap', () => {
  const chapter = (n: number, done: number): PlanTask => ({ text: `Test - Chapter ${n}`, target: 1, done })
  const blitz = (done: number): PlanTask => ({ text: 'Blitz', target: 4, done })
  const plan = normalizePlan({
    id: 'p',
    name: 'Recap',
    startDate: new Date(2026, 8, 28).getTime(),
    createdAt: 0,
    weeks: [
      {
        name: '',
        days: [
          { note: 'tired', tasks: [chapter(1, 1), blitz(1)] },
          { note: '', tasks: [chapter(2, 1), { ...blitz(1), missed: [3] }] },
          { note: '', tasks: [blitz(0), { text: 'Once', target: 1, done: 0 }] },
        ],
      },
    ],
  } as StudyPlan)
  const noon = (day: number) => new Date(2026, 8, day, 12).getTime()

  it('adds a finished plan up, chapters together and the most missed first', () => {
    const recap = planRecap(plan, [], noon(1 + 30))!
    expect(recap.over).toBe(true)
    expect(recap.progress).toEqual({ done: 4, total: 15 })
    expect(recap.tasks.map(row => [row.text, row.done, row.total, row.days])).toEqual([
      ['Blitz', 2, 12, 3],
      ['Test', 2, 2, 2],
    ])
    expect(recap.once).toMatchObject({ done: 0, total: 1, days: 1 })
    expect(recap.notes.map(note => note.text)).toEqual(['tired'])
  })

  it('stops at today, where only what was said counts', () => {
    const recap = planRecap(plan, [], noon(29))!
    expect(recap.over).toBe(false)
    // all of Monday, then one chapter, one blitz done and one blitz marked not done
    expect(recap.progress).toEqual({ done: 4, total: 5 + 3 })
    expect(planRecap(plan, [], noon(27))).toBeNull()
  })

  it('counts the games of its own days, and none against an engine', () => {
    const game = (playedAt: number, more = {}) =>
      ({ playedAt, source: 'chesscom', timeClass: 'rapid', result: 'win', ...more }) as GameRecord
    const games = [game(noon(28)), game(noon(27)), game(noon(28), { opponentIsBot: true })]
    expect(planRecap(plan, games, noon(40))!.games).toMatchObject([{ total: 1, wins: 1 }])
  })
})

describe('what a sprint and a week are about', () => {
  const week = () => ({ name: '', days: [] })
  const plan = { id: 'p', name: '', startDate: 0, createdAt: 0, sprintWeeks: 2, weeks: [week(), week(), week()] } as StudyPlan

  it('survives a save and a read, and is never stored empty', () => {
    const chapter = { title: 'Silman', note: 'Part 4' }
    const written = withSprintFocus(plan, 1, { text: 'rook endgames', references: [chapter, { title: '' }] })
    written.weeks = written.weeks.map((one, at) => ({ ...one, focus: { text: at === 2 ? 'Lucena' : ' ', references: [] } }))
    const read = normalizePlan({ id: 'p', ...planBody(written) })
    expect(read.sprintFocus).toEqual([{ text: '' }, { text: 'rook endgames', references: [chapter] }])
    expect(focusOf(read, 2)).toEqual([read.sprintFocus![1], { text: 'Lucena' }])
    expect('focus' in read.weeks[0]).toBe(false)
    expect(focusOf(read, 0)).toEqual([])
    expect('sprintFocus' in planBody(withSprintFocus(read, 1, { text: ' ' }))).toBe(false)
  })
})
