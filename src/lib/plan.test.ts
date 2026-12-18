import { describe, expect, it } from 'vitest'
import { blankTask, moveTask, normalizePlan, planBody, planWithTemplate, scoreTotals, sprintOf, templateChanged, templateFor, withTaskScore } from './plan'
import { closingRatings, poolsFollowed } from './rating-history'
import type { GameRecord, PlanTask, StudyPlan } from '@/types/chess'

const task: PlanTask = { text: '1001 exercises', target: 20, done: 0 }

describe('task scores', () => {
  it('counts the task along and clears a not done', () => {
    const scored = withTaskScore({ ...task, missed: true }, { right: 14, wrong: 4 })
    expect(scored.score).toEqual({ right: 14, wrong: 4 })
    expect(scored.done).toBe(18)
    expect(scored.missed).toBeUndefined()
  })

  it('never counts past the target, and an empty score is no score', () => {
    expect(withTaskScore({ ...task, target: 1 }, { right: 18, wrong: 4 }).done).toBe(1)
    expect('score' in withTaskScore(task, { right: 0, wrong: 0, which: ' ' })).toBe(false)
  })

  it('is this day’s, so a new week starts without it', () => {
    expect(blankTask(withTaskScore(task, { right: 1, wrong: 1 })).score).toBeUndefined()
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
          { note: '', tasks: [withTaskScore(task, { right: 15, wrong: 5, review: '124, 131' })] },
          { note: '', tasks: [withTaskScore({ ...task, text: '1001  Exercises' }, { right: 18, wrong: 2 })] },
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
    expect(normalizePlan({ ...plan, ...body }).weeks[0].days[0].tasks[0].score?.review).toBe('124, 131')
  })

  it('adds scores up by the task’s words', () => {
    const [total] = scoreTotals(plan)
    expect(total).toMatchObject({ right: 33, wrong: 7 })
    expect(total.review).toHaveLength(1)
  })
})

describe('the OTB pool', () => {
  it('reads uploaded classical games, and a plan can follow only some pools', () => {
    const game = {
      source: 'upload',
      timeClass: 'classical',
      userRating: 1650,
      opponentIsBot: false,
      playedAt: new Date(2026, 2, 1, 12).getTime(),
    } as GameRecord
    expect(Object.values(closingRatings([game]))[0]).toEqual({ 'upload:classical': 1650 })
    expect(poolsFollowed(['upload:classical']).map(pool => pool.id)).toEqual(['upload:classical'])
    expect(poolsFollowed(undefined).length).toBeGreaterThan(1)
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

  it('drags a task out of a review week as the review week drew it', () => {
    const moved = moveTask(plan, { week: 1, day: 0, index: 0 }, { week: 0, day: 0, index: 0 })
    expect(moved.weeks[0].days[0].tasks.map(t => t.text)).toEqual(['review', 'normal'])
    expect(moved.weeks[1].days[0].tasks).toEqual([])
  })
})
