import { chessDayKey, dayKey } from './days'
import { dayDate, resolveDay, templateFor, type Progress } from './plan'
import { computeStats, type StatBlock } from './stats'
import { gameWritten, hasReview } from './review'
import { SOURCE_LABEL, TIME_CLASSES, type GameRecord, type PlanTask, type Source, type StudyPlan } from '@/types/chess'

export interface TaskTotal extends Progress {
  text: string
  /** How many days asked for it. */
  days: number
}

export interface GameTotal extends StatBlock {
  label: string
  reviewed: number
  /** Games with at least one move written up in full. */
  written: number
}

export interface PlanRecap {
  /** Whether its last day is behind you. */
  over: boolean
  progress: Progress
  /** Tasks asked for on several days, the most left undone first. */
  tasks: TaskTotal[]
  /** The ones asked for on a single day, together. */
  once: TaskTotal
  /** One entry per week reached. */
  weeks: Progress[]
  /** One per position in a week, which is always the same weekday. */
  weekdays: (Progress & { at: number })[]
  games: GameTotal[]
  notes: { at: number; task: string; text: string }[]
}

/** `Yusupov Test - Chapter 3` and `Chapter 4` are one thing asked for twice. */
const taskName = (text: string) => text.trim().replace(/[\s–-]*\bchapter\s+\d+.*$/i, '') || text.trim()

/**
 * What a plan has come to, over the days it has reached. Null before it starts.
 *
 * Today counts only what has been said about it, done or not done: a task you have all
 * evening for is not one you are behind on.
 */
export function planRecap(plan: StudyPlan, games: GameRecord[], now = Date.now()): PlanRecap | null {
  const today = chessDayKey(now)
  const progress: Progress = { done: 0, total: 0 }
  const tasks = new Map<string, TaskTotal>()
  const weeks: Progress[] = []
  const weekdays: PlanRecap['weekdays'] = []
  const notes: PlanRecap['notes'] = []
  const dates = new Set<string>()
  let over = true

  const asked = (task: PlanTask, key: string) =>
    key === today ? task.done + (task.missed?.length ?? 0) : task.target

  plan.weeks.forEach((week, w) => {
    week.days.forEach((stored, d) => {
      const at = dayDate(plan, w, d)
      const key = dayKey(at)
      if (key >= today) over = false
      if (key > today) return

      dates.add(key)
      weeks[w] ??= { done: 0, total: 0 }
      weekdays[d] ??= { done: 0, total: 0, at }
      const day = resolveDay(stored, templateFor(plan, d, w))

      const seen = new Set<string>()
      for (const task of day.tasks) {
        const text = taskName(task.text)
        const id = text.replace(/\s+/g, ' ').toLowerCase()
        const row = tasks.get(id) ?? { text, done: 0, total: 0, days: 0 }
        tasks.set(id, row)
        if (!seen.has(id)) row.days += 1
        seen.add(id)
        for (const sum of [progress, weeks[w], weekdays[d], row]) {
          sum.done += Math.min(task.done, task.target)
          sum.total += asked(task, key)
        }
        if (task.note?.trim()) notes.push({ at, task: task.text, text: task.note.trim() })
      }
      if (day.note.trim()) notes.push({ at, task: '', text: day.note.trim() })
    })
  })

  if (dates.size === 0) return null

  const counted = [...tasks.values()].filter(task => task.total > 0)
  const single = counted.filter(task => task.days === 1)
  const played = games.filter(game => !game.opponentIsBot && dates.has(chessDayKey(game.playedAt)))

  return {
    over,
    progress,
    tasks: counted
      .filter(task => task.days > 1)
      .sort((a, b) => b.total - b.done - (a.total - a.done) || b.total - a.total),
    once: single.reduce(
      (sum, task) => ({ ...sum, done: sum.done + task.done, total: sum.total + task.total, days: sum.days + 1 }),
      { text: 'Asked for on one day only', done: 0, total: 0, days: 0 },
    ),
    weeks,
    weekdays,
    games: (Object.keys(SOURCE_LABEL) as Source[])
      .flatMap(source =>
        TIME_CLASSES.map(timeClass => {
          const pool = played.filter(game => game.source === source && game.timeClass === timeClass)
          return {
            label: `${SOURCE_LABEL[source]} ${timeClass}`,
            ...computeStats(pool),
            reviewed: pool.filter(hasReview).length,
            written: pool.filter(game => gameWritten(game)?.full).length,
          }
        }),
      )
      .filter(pool => pool.total > 0)
      .sort((a, b) => b.total - a.total),
    notes,
  }
}
