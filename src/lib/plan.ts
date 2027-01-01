import { addDays, chessDayKey, dayKey, formatDay, formatShortDay, startOfDay } from './days'
import { hasReview } from './review'
import type {
  GameRecord,
  NewStudyPlan,
  PlanDay,
  PlanFocus,
  PlanReference,
  PlanTask,
  PlanTemplateDay,
  PlanWeek,
  PlanWeekTemplate,
  StudyPlan,
  ScoreResult,
  TaskScore,
} from '@/types/chess'

export {
  DAY_MS,
  DAY_START_HOUR,
  addDays,
  chessDayKey,
  dayKey,
  formatDay,
  formatShortDay,
  startOfDay,
} from './days'

/** A week is the unit a plan is written in, so it is the unit a plan is made of. */
export const DAYS_PER_WEEK = 7

/** Longer than this and it stops being a plan and becomes a calendar. */
export const MAX_PLAN_WEEKS = 26

/* ------------------------------------------------------------------- reading */

/**
 * A note on a task, set or removed — never assigned empty.
 *
 * The one rule the field has, in the one place that can enforce it. Firestore rejects a
 * document carrying `undefined` anywhere in it, and `planBody` writes `plan.weeks`
 * straight through, so a task must never be handed an undefined note; and an empty
 * string is not a note, so it is deleted rather than stored on every task of every day.
 *
 * It matters for a second reason the exercise sheet already found: `dayChanged` compares
 * the working copy against the server's by value, so a writer that stripped empties
 * while the screen kept them would leave a day reading as unsaved for ever.
 */
export function withTaskNote(task: PlanTask, note: string): PlanTask {
  const next = { ...task }
  if (note.trim().length > 0) next.note = note
  else delete next.note
  return next
}

/**
 * A task as a new day should start it: nothing done, nothing written.
 *
 * Both halves are about the *instance* rather than the task. A template says what to do;
 * how many you got through and how it went are what this particular day has to report,
 * so copying either into next week would be putting words in your mouth — and a score
 * from March sitting on an untouched day in April is worse than no score at all.
 */
export function blankTask(task: PlanTask): PlanTask {
  const next = withTaskNote({ ...task, done: 0 }, '')
  delete next.missed
  delete next.score
  return next
}

/** What one exercise is worth: 1 unless it says otherwise. */
export const worth = (result: ScoreResult | undefined): number => result?.of ?? 1

/**
 * A score on a task, set or removed — the `withTaskNote` rule for the score.
 *
 * Results are cleaned to whole points, `got` never past `of`, and trailing empties
 * dropped; a score with nothing in it is deleted rather than stored. Marking exercises
 * also counts the task along — up to its own target — and where it does, takes off a
 * *not done*, since a score says it happened. A score from before exercises had chips has no `results` and
 * is dropped: nothing was ever written in that shape.
 */
export function withTaskScore(task: PlanTask, score: Partial<TaskScore> | null): PlanTask {
  const next = { ...task }
  const count = (value: unknown) => Math.max(0, Math.round(Number(value) || 0))

  const results: ScoreResult[] = (Array.isArray(score?.results) ? score.results : []).map(raw => {
    const of = Math.max(1, Math.min(99, count(raw?.of) || 1))
    const entry: ScoreResult = of === 1 ? {} : { of }
    if (raw?.got !== undefined && raw?.got !== null) entry.got = Math.min(of, count(raw.got))
    return entry
  })
  while (results.length > 0 && Object.keys(results[results.length - 1]).length === 0) results.pop()

  const clean: TaskScore = { results }
  if (score?.first !== undefined && score.first !== null && Number.isFinite(Number(score.first))) {
    clean.first = count(score.first)
  }
  if (results.length === 0 && clean.first === undefined) {
    delete next.score
    return next
  }

  next.score = clean
  const marked = results.filter(result => result.got !== undefined).length
  const counted = Math.min(next.target, marked)
  if (counted > next.done) {
    next.done = counted
    delete next.missed
  }
  return next
}

/** How exercise `index` of a task is numbered: from its first number, or from 1. */
export function exerciseLabel(score: TaskScore | undefined, index: number): string {
  return String((score?.first ?? 1) + index)
}

export interface ScoreSummary {
  /** Exercises marked. */
  marked: number
  /** Points scored, out of the points the marked ones were worth. */
  got: number
  of: number
  /** The ones that went wrong, by their number, with the points where it was partial. */
  wrong: string[]
}

/** A task's score as it reads: `25/30`, and which ones to go back to. */
export function scoreSummary(score: TaskScore | undefined): ScoreSummary | null {
  if (!score) return null
  const summary: ScoreSummary = { marked: 0, got: 0, of: 0, wrong: [] }
  score.results.forEach((result, index) => {
    if (result.got === undefined) return
    summary.marked += 1
    summary.got += result.got
    summary.of += worth(result)
    if (result.got < worth(result)) {
      const label = exerciseLabel(score, index)
      summary.wrong.push(worth(result) > 1 ? `${label} (${result.got}/${worth(result)})` : label)
    }
  })
  return summary.marked === 0 ? null : summary
}

/**
 * Which boxes of a task are marked as not done, by their place from 0.
 *
 * Deleted rather than left empty, the rule every optional field here follows. A box is
 * done or not done and never both, so `done` gives way to what is marked.
 */
export function withMissed(task: PlanTask, missed: number[]): PlanTask {
  const next = { ...task }
  const boxes = [...new Set(missed)].filter(at => at >= 0 && at < task.target).sort((a, b) => a - b)
  if (boxes.length > 0) next.missed = boxes
  else delete next.missed
  next.done = Math.min(task.done, task.target - boxes.length)
  return next
}

export type BoxState = 'done' | 'missed' | 'open'

/** Each box of a task: the marked ones where they were marked, the done ones filling the rest. */
export function boxStates(task: PlanTask): BoxState[] {
  let left = task.done
  return Array.from({ length: task.target }, (_, at) => {
    if (task.missed?.includes(at)) return 'missed'
    return left-- > 0 ? 'done' : 'open'
  })
}

/**
 * A press on one box: open, then done, then not done, then open again.
 *
 * Pressing an open one says everything up to it is done, so five puzzles is one press on
 * the last. No press changes how another marked box reads: a not done with done ones
 * after it goes back to done, since clearing it would move the gap along to them.
 */
export function pressBox(task: PlanTask, at: number): PlanTask {
  const states = boxStates(task)
  const missed = task.missed ?? []
  if (states[at] === 'open') {
    return { ...task, done: states.slice(0, at + 1).filter(state => state !== 'missed').length }
  }
  if (states[at] === 'done') return withMissed({ ...task, done: task.done - 1 }, [...missed, at])
  const doneAfter = states.slice(at + 1).includes('done')
  return withMissed({ ...task, done: task.done + (doneAfter ? 1 : 0) }, missed.filter(box => box !== at))
}

/** Every box not done yet, marked as not done. What is done stays done. */
export function missRest(task: PlanTask): PlanTask {
  return withMissed(
    task,
    boxStates(task).flatMap((state, at) => (state === 'done' ? [] : [at])),
  )
}

/** Nothing left to say about it, and not all of it was done. */
export function taskMissed(task: PlanTask): boolean {
  const missed = task.missed?.length ?? 0
  return missed > 0 && task.done + missed >= task.target
}

/** A task from either shape: `done: true` was one of one, `done: false` none of one. */
function normalizeTask(raw: PlanTask): PlanTask {
  const legacy = raw as PlanTask & { done: number | boolean }
  const note = typeof raw.note === 'string' ? raw.note : ''

  if (typeof legacy.done === 'boolean') {
    return withTaskNote({ text: raw.text ?? '', target: 1, done: legacy.done ? 1 : 0 }, note)
  }

  const target = Math.max(1, Math.round(raw.target ?? 1))
  const task = withMissed(
    withTaskNote(
      {
        text: raw.text ?? '',
        target,
        done: Math.max(0, Math.min(Math.round(legacy.done ?? 0), target)),
      },
      note,
    ),
    // `true` was the whole task, before a box could be marked by itself
    (raw.missed as unknown) === true
      ? Array.from({ length: target }, (_, at) => at)
      : Array.isArray(raw.missed)
        ? raw.missed
        : [],
  )
  if (!raw.score) return task
  // written back as stored: the writer's counting-along is for an edit, not a read
  const scored = withTaskScore(task, raw.score)
  return { ...scored, done: task.done, ...(task.missed ? { missed: task.missed } : {}) }
}

/** References with a title, each optional field set or left out. */
function cleanReferences(raw: PlanReference[] | undefined): PlanReference[] {
  return (Array.isArray(raw) ? raw : [])
    .filter(ref => ref && typeof ref.title === 'string' && ref.title.trim())
    .map(ref => {
      const clean: PlanReference = { title: ref.title }
      if (ref.url?.trim()) clean.url = ref.url
      if (ref.note?.trim()) clean.note = ref.note
      return clean
    })
}

/** A focus as it is stored, or null when nothing is written in it. */
function cleanFocus(raw: PlanFocus | undefined): PlanFocus | null {
  const text = typeof raw?.text === 'string' ? raw.text : ''
  const references = cleanReferences(raw?.references)
  if (!text.trim() && references.length === 0) return null
  return references.length > 0 ? { text, references } : { text }
}

/** The focus of each week and sprint cleaned, and absent where nothing is written. */
function withFocus<T extends Pick<StudyPlan, 'weeks' | 'sprintFocus'>>(plan: T): T {
  const next = {
    ...plan,
    weeks: plan.weeks.map(week => {
      if (!('focus' in week)) return week
      const { focus: raw, ...rest } = week
      const focus = cleanFocus(raw)
      return focus ? { ...rest, focus } : rest
    }),
  }
  const sprints = (Array.isArray(plan.sprintFocus) ? plan.sprintFocus : []).map(cleanFocus)
  if (sprints.some(Boolean)) next.sprintFocus = sprints.map(focus => focus ?? { text: '' })
  else delete next.sprintFocus
  return next
}

/** The plan's goals and references, empties dropped — absent rather than empty. */
function withBrief(plan: StudyPlan): StudyPlan {
  const next = { ...plan }
  const goals = (plan.goals ?? []).filter(goal => typeof goal === 'string' && goal.trim())
  const references = cleanReferences(plan.references)
  const pools = Array.isArray(plan.pools) ? plan.pools.filter(id => typeof id === 'string') : null

  if (goals.length > 0) next.goals = goals
  else delete next.goals
  if (references.length > 0) next.references = references
  else delete next.references
  if (pools) next.pools = pools
  else delete next.pools
  return next
}

/**
 * The template in the shape the code expects: one entry per day, however short.
 *
 * Padded to a full week rather than refused, so the editor always draws seven rows and
 * a template written when a week was shorter does not lose the days it did have. A
 * template of nothing at all is dropped entirely — absent rather than seven empty
 * entries, which is what `planBody` must be able to leave out and what lets a day stop
 * inheriting the moment the last task goes.
 *
 * **Two shapes are read.** It was built as `PlanTask[][]` and that cannot be stored:
 * Firestore refuses an array directly inside an array and rejects the whole document,
 * so the first save carrying a template failed with *"Nested arrays are not
 * supported"*. The bare list is still read because a draft on the device holds the
 * shape the screen was using when it was written — the same habit every stored shape
 * here follows, and in this case it is what saves a template somebody had just typed
 * out from being thrown away by the fix for it.
 */
export function normalizeTemplate(raw: unknown): PlanTemplateDay[] | null {
  if (!Array.isArray(raw)) return null

  const days = Array.from({ length: DAYS_PER_WEEK }, (unused, index) => {
    const entry = raw[index]
    // the stored shape is `{ tasks }`; a bare list is a draft from before that
    const tasks = Array.isArray(entry)
      ? entry
      : Array.isArray((entry as PlanTemplateDay | undefined)?.tasks)
        ? (entry as PlanTemplateDay).tasks
        : []

    return {
      tasks: (tasks as PlanTask[]).map(normalizeTask).filter(task => task.text.trim()),
    }
  })

  return days.some(day => day.tasks.length > 0) ? days : null
}

/**
 * A stored plan in the shape the code expects, whatever shape it was written in.
 *
 * Two have existed. The first was a flat `days` array whose tasks were ticked or not;
 * this one is weeks of days whose tasks are counted. Both are converted on read rather
 * than migrated, the same habit as `betterMovesOf` and the pre-game ratings — and since
 * `updatePlan` replaces the document, a plan rewrites itself into the new shape the
 * first time you touch it.
 */
export function normalizePlan(raw: StudyPlan): StudyPlan {
  const legacy = raw as StudyPlan & { days?: PlanDay[] }
  const weeks = Array.isArray(raw.weeks)
    ? raw.weeks
    : [{ name: '', days: Array.isArray(legacy.days) ? legacy.days : [] }]

  const template = normalizeTemplate(raw.template)
  const next: StudyPlan = {
    ...raw,
    weeks: weeks.map(week => ({
      name: week.name ?? '',
      days: (week.days ?? []).map(day => ({
        note: day.note ?? '',
        tasks: (day.tasks ?? []).map(normalizeTask),
      })),
      ...(typeof week.template === 'string' && week.template ? { template: week.template } : {}),
      ...(week.focus ? { focus: week.focus } : {}),
    })),
  }

  // absent rather than seven empty lists, so `planBody` has nothing to write
  if (template) next.template = template
  else delete next.template

  const weekTemplates = (Array.isArray(raw.weekTemplates) ? raw.weekTemplates : [])
    .filter(entry => entry && typeof entry.id === 'string' && entry.id)
    .map(entry => {
      const clean: PlanWeekTemplate = {
        id: entry.id,
        name: typeof entry.name === 'string' ? entry.name : '',
        // an empty one is kept: it is a kind of week you named before filling it
        days: normalizeTemplate(entry.days) ?? emptyTemplateDays(),
      }
      if (typeof entry.color === 'string' && entry.color) clean.color = entry.color
      return clean
    })
  if (weekTemplates.length > 0) next.weekTemplates = weekTemplates
  else delete next.weekTemplates

  const sprint = Math.round(Number(raw.sprintWeeks))
  if (sprint >= 2 && sprint <= MAX_SPRINT_WEEKS) next.sprintWeeks = sprint
  else delete next.sprintWeeks

  return withBrief(withFocus(next))
}

/** The stored shape of a plan, without the document id Firestore keeps separately. */
export function planBody(plan: StudyPlan): NewStudyPlan {
  // a focus is edited as you type too
  const { weeks, sprintFocus } = withFocus(plan)
  const body: NewStudyPlan = {
    name: plan.name,
    startDate: plan.startDate,
    weeks,
    createdAt: plan.createdAt,
  }

  // set or left out, never assigned undefined — one of those rejects the whole document
  if (plan.template) body.template = plan.template
  if (plan.weekTemplates?.length) body.weekTemplates = plan.weekTemplates
  if (plan.sprintWeeks) body.sprintWeeks = plan.sprintWeeks
  if (sprintFocus) body.sprintFocus = sprintFocus
  // the brief is edited as you type, so it is cleaned here rather than trusted
  const brief = withBrief(plan)
  if (brief.goals) body.goals = brief.goals
  if (brief.references) body.references = brief.references
  if (brief.pools) body.pools = brief.pools
  return body
}

/* --------------------------------------------------------------------- dates */

/** Which day of the plan this is, counting from zero across every week before it. */
export function dayOffset(
  plan: Pick<StudyPlan, 'weeks'>,
  weekIndex: number,
  dayIndex: number,
): number {
  let offset = dayIndex
  for (let i = 0; i < weekIndex; i++) offset += plan.weeks[i]?.days.length ?? 0
  return offset
}

/**
 * The date an offset falls on.
 *
 * Counted on the calendar rather than by adding `offset * DAY_MS`, because a day is not
 * always 24 hours. Adding milliseconds across a clock change lands an hour short and
 * every later day reads as the one before it at 23:00 — a plan running through 5 April
 * 2026 in this timezone showed two day fours and no day five. `new Date(y, m, d + n)`
 * normalises over month ends, year ends and clock changes alike.
 */
export function dateAt(plan: Pick<StudyPlan, 'startDate'>, offset: number): number {
  return addDays(startOfDay(plan.startDate), offset)
}

/** The date of one day of one week. */
export function dayDate(
  plan: Pick<StudyPlan, 'startDate' | 'weeks'>,
  weekIndex: number,
  dayIndex: number,
): number {
  return dateAt(plan, dayOffset(plan, weekIndex, dayIndex))
}

/** "28 Sep – 4 Oct", the span a week or a plan covers. */
function rangeLabel(from: number, to: number): string {
  return `${formatShortDay(from)} to ${formatShortDay(to)}`
}

export function weekRange(plan: Pick<StudyPlan, 'startDate' | 'weeks'>, weekIndex: number): string {
  const days = plan.weeks[weekIndex]?.days.length ?? 0
  if (days === 0) return ''
  return rangeLabel(dayDate(plan, weekIndex, 0), dayDate(plan, weekIndex, days - 1))
}

export function planRange(plan: Pick<StudyPlan, 'startDate' | 'weeks'>): string {
  const total = plan.weeks.reduce((count, week) => count + week.days.length, 0)
  if (total === 0) return formatDay(plan.startDate)
  return rangeLabel(dateAt(plan, 0), dateAt(plan, total - 1))
}

/** What a week is called: its own name, or where it sits. */
export function weekLabel(week: PlanWeek, index: number): string {
  return week.name.trim() || `Week ${index + 1}`
}

export interface RatingWindow {
  /** The day the stretch is measured from: the close before its first day. */
  start: string
  /** The day it is measured to. */
  end: string
  /** Whether the stretch is behind you, so the end is its own rather than today's. */
  over: boolean
}

/**
 * The two days a stretch of a plan is read between: what you were rated going into it,
 * and where it stands now.
 *
 * "Now" stops at the stretch's own last day once that day is behind you — a week that ran
 * in March answers for March, not for everything played since, and its end is therefore
 * the same number the week after it reads as its start. While a stretch is still running
 * the end is the last day anything is known about, which is today's rating: the history
 * carries the last close forward, so asking for today and asking for its own end give the
 * same number, and using its end keeps the clock out of a render.
 *
 * Null when nothing is known yet.
 */
function ratingWindow(
  from: number,
  to: number,
  lastKnownDay: string | undefined,
): RatingWindow | null {
  if (!lastKnownDay) return null

  const start = dayKey(addDays(from, -1))
  const finish = dayKey(to)
  const over = finish < lastKnownDay

  return { start, end: over ? finish : lastKnownDay, over }
}

/** The whole plan, day one to its last day. Null when it has no days. */
export function planRatingWindow(
  plan: Pick<StudyPlan, 'startDate' | 'weeks'>,
  lastKnownDay: string | undefined,
): RatingWindow | null {
  const length = plan.weeks.reduce((count, week) => count + week.days.length, 0)
  if (length === 0) return null

  return ratingWindow(dateAt(plan, 0), dateAt(plan, length - 1), lastKnownDay)
}

/** One week of it, on the same rule, so a week's end is the next week's start. */
export function weekRatingWindow(
  plan: Pick<StudyPlan, 'startDate' | 'weeks'>,
  weekIndex: number,
  lastKnownDay: string | undefined,
): RatingWindow | null {
  const days = plan.weeks[weekIndex]?.days.length ?? 0
  if (days === 0) return null

  return ratingWindow(dayDate(plan, weekIndex, 0), dayDate(plan, weekIndex, days - 1), lastKnownDay)
}

/* ------------------------------------------------------------------ progress */

export interface Progress {
  done: number
  total: number
}

/* ------------------------------------------------------------- the template */

/** Whether the template differs from the copy Firestore has. */
export function templateChanged(a: TemplateFields, b: TemplateFields): boolean {
  const of = (plan: TemplateFields) =>
    JSON.stringify([plan.template ?? null, plan.weekTemplates ?? null, plan.sprintWeeks ?? null])
  return of(a) !== of(b)
}

/** What the template card writes: the plan's own week, the other kinds, and the sprint length. */
type TemplateFields = Pick<StudyPlan, 'template' | 'weekTemplates' | 'sprintWeeks'>

/**
 * The stored plan with the template replaced, for saving that and nothing else.
 *
 * The same bargain a day makes: the whole document still goes over the wire, and what
 * makes it a *partial* save is what is in it — the server's own copy with one field put
 * into it, so every other edit on the device stays a draft. A template is the thing you
 * set up before there is anything to tick, so being made to commit a half-written week
 * of days to keep it is exactly the wrong unit.
 */
export function planWithTemplate(stored: NewStudyPlan, plan: TemplateFields): NewStudyPlan {
  const next: NewStudyPlan = { ...stored }
  if (plan.template) next.template = plan.template
  else delete next.template
  if (plan.weekTemplates?.length) next.weekTemplates = plan.weekTemplates
  else delete next.weekTemplates
  if (plan.sprintWeeks) next.sprintWeeks = plan.sprintWeeks
  else delete next.sprintWeeks
  return next
}

/* ---------------------------------------------------------- the template as text */

/**
 * The template written out as JSON, and read back.
 *
 * Seven lists of plain strings, because the app already has one answer to what a
 * template line means: `parseTaskLine`, where a trailing `×5` is how many of the thing
 * there are. So the exported shape is the shape you would type into the form that
 * creates a plan, and a week can be written by hand in a text editor without knowing
 * anything about `target` or `done`.
 *
 * It is a whole week rather than a diff: an import **replaces** the template, which is
 * the only rule that can be stated in one line and the only one where pasting the same
 * thing twice does the same thing once.
 */
export interface TemplateJson {
  template: string[][]
}

/** `solve puzzles ×5`, or just the text where there is one of it. */
export function templateLine(task: PlanTask): string {
  return task.target > 1 ? `${task.text} ×${task.target}` : task.text
}

export function templateToJson(template: StudyPlan['template']): string {
  const days = Array.from({ length: DAYS_PER_WEEK }, (unused, index) =>
    (template?.[index]?.tasks ?? []).map(templateLine),
  )

  return JSON.stringify({ template: days }, null, 2)
}

/**
 * A template read out of pasted JSON, or a reason it cannot be.
 *
 * Deliberately forgiving about everything except the shape: a short week is padded, a
 * long one is cut to seven, and an entry that is not a list of strings is read as an
 * empty day rather than refusing the paste. What it will not do is guess — text that is
 * not JSON, or JSON that is not an object with a `template` array, comes back as an
 * error, because silently importing nothing looks exactly like importing an empty week.
 */
export function templateFromJson(text: string): { template: PlanTemplateDay[] | null } | string {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return 'That is not JSON.'
  }

  // a bare array of days is accepted too: it is what the field itself looks like
  const raw = Array.isArray(parsed)
    ? parsed
    : (parsed as TemplateJson | null)?.template

  if (!Array.isArray(raw)) return 'No `template` array in there.'

  const days: PlanTemplateDay[] = Array.from({ length: DAYS_PER_WEEK }, (unused, index) => {
    const entry = raw[index]
    const lines = Array.isArray(entry) ? entry : []

    return {
      tasks: lines
        .filter((line): line is string => typeof line === 'string')
        .map(parseTaskLine)
        .filter((task): task is PlanTask => task !== null),
    }
  })

  return { template: days.some(day => day.tasks.length > 0) ? days : null }
}

/**
 * What the template asks for at this position in a week, which may be nothing — the
 * week's own kind when it follows one, the plan's template otherwise. Without a week it
 * is the plan's template.
 */
export function templateFor(
  plan: Pick<StudyPlan, 'template' | 'weekTemplates' | 'weeks'>,
  dayIndex: number,
  weekIndex?: number,
): PlanTask[] {
  const kind = weekIndex === undefined ? null : weekTemplateOf(plan, weekIndex)
  return (kind ? kind.days : plan.template)?.[dayIndex]?.tasks ?? []
}

/** The kind of week a week follows, or null for the plan's own template — or one since deleted. */
export function weekTemplateOf(
  plan: Pick<StudyPlan, 'weekTemplates' | 'weeks'>,
  weekIndex: number,
): PlanWeekTemplate | null {
  const id = plan.weeks[weekIndex]?.template
  return (id && plan.weekTemplates?.find(kind => kind.id === id)) || null
}

/** Seven empty days, for a kind of week named before it is filled in. */
export function emptyTemplateDays(): PlanTemplateDay[] {
  return Array.from({ length: DAYS_PER_WEEK }, () => ({ tasks: [] }))
}

/** The longest sprint a plan can be split into, in weeks. */
export const MAX_SPRINT_WEEKS = 8

/** Which sprint a week is in, counting from 0, or null when the plan is not in sprints. */
export function sprintOf(plan: Pick<StudyPlan, 'sprintWeeks'>, weekIndex: number): number | null {
  return plan.sprintWeeks ? Math.floor(weekIndex / plan.sprintWeeks) : null
}

/** The plan with what one sprint is about changed, by its place from 0. */
export function withSprintFocus(plan: StudyPlan, sprint: number, focus: PlanFocus): StudyPlan {
  const length = Math.max(sprint + 1, plan.sprintFocus?.length ?? 0)
  return {
    ...plan,
    sprintFocus: Array.from({ length }, (_, at) => (at === sprint ? focus : (plan.sprintFocus?.[at] ?? { text: '' }))),
  }
}

/** What a week is for: its sprint's focus, then its own. */
export function focusOf(
  plan: Pick<StudyPlan, 'weeks' | 'sprintWeeks' | 'sprintFocus'>,
  weekIndex: number,
): PlanFocus[] {
  const sprint = sprintOf(plan, weekIndex)
  return [sprint === null ? undefined : plan.sprintFocus?.[sprint], plan.weeks[weekIndex]?.focus].flatMap(
    focus => cleanFocus(focus) ?? [],
  )
}

/**
 * Whether a day is still being shown through the template rather than its own tasks.
 *
 * One rule, and it is the whole mechanism: **a day with no tasks of its own inherits**.
 * No flag, no tombstones, nothing stored to say which of the two a day is — so a day
 * cannot get into a state where the screen and the document disagree about whether it
 * has been filled in.
 *
 * The honest consequence is that clearing every task off a real day puts the template
 * back. That is the right answer far more often than it is the wrong one: a day you
 * have emptied is a day you have nothing to say about, which is exactly what an
 * untouched day is.
 */
export function inheritsTemplate(day: PlanDay, template: PlanTask[]): boolean {
  return day.tasks.length === 0 && template.length > 0
}

/**
 * A day as the screen shows it: its own tasks, or the template's where it has none.
 *
 * This is also where a day becomes real, which is why there is no separate step for it.
 * Every edit is applied to the **resolved** day and written back, so the first thing you
 * say about a Monday writes that Monday — the template's tasks and your change together
 * — and every control the card already had goes on working on an ordinary day.
 */
export function resolveDay(day: PlanDay, template: PlanTask[]): PlanDay {
  if (!inheritsTemplate(day, template)) return day
  return { ...day, tasks: template.map(blankTask) }
}

/** A task is finished when every one of it is. */
export function taskComplete(task: PlanTask): boolean {
  return task.target > 0 && task.done >= task.target
}

/**
 * Progress counts the things, not the lines: five puzzles out of five is five done, so
 * a day of "5 puzzles" and "1 game" reads 3/6 when you have solved three. Counting lines
 * instead would leave a day looking untouched until a whole task was finished.
 */
export function dayProgress(day: PlanDay): Progress {
  return day.tasks.reduce<Progress>(
    (total, task) => ({
      done: total.done + Math.min(task.done, task.target),
      total: total.total + task.target,
    }),
    { done: 0, total: 0 },
  )
}

function sum(parts: Progress[]): Progress {
  return parts.reduce(
    (total, part) => ({ done: total.done + part.done, total: total.total + part.total }),
    { done: 0, total: 0 },
  )
}

type Templated = Pick<StudyPlan, 'template' | 'weekTemplates' | 'weeks'>

/** One week's progress, counting what the template asks of a day nobody has touched. */
export function weekProgress(plan: Templated, index: number): Progress {
  return sum(
    plan.weeks[index].days.map((day, at) => dayProgress(resolveDay(day, templateFor(plan, at, index)))),
  )
}

export function planProgress(plan: Templated): Progress {
  return sum(plan.weeks.map((_, index) => weekProgress(plan, index)))
}

/** A day with something to do and all of it done. An empty day is not finished. */
export function isDayComplete(day: PlanDay): boolean {
  const { done, total } = dayProgress(day)
  return total > 0 && done === total
}

/**
 * A day you have finished *with*: everything on it is either done or marked not done.
 *
 * Distinct from complete, and the distinction is the point. A Tuesday where you did
 * three things and deliberately skipped the fourth will never read `7/7`, so under the
 * completeness rule it stayed open for ever — among the days still asking something of
 * you, which it is not. Marking a task is a thing you *said*, and a day you have said
 * everything about is done with whatever its figure reads.
 *
 * It is what the card folds on, while `isDayComplete` goes on meaning what it says,
 * because the two answer different questions: one is how much of the plan you did, the
 * other is whether there is anything left to write down.
 */
export function isDaySettled(day: PlanDay): boolean {
  if (day.tasks.length === 0) return false
  return day.tasks.every(task => taskComplete(task) || taskMissed(task))
}

/* --------------------------------------------------------------------- today */

export interface PlanPosition {
  week: number
  day: number
}

/**
 * Where today sits in the plan, or null when today falls outside it. This is what opens
 * the right week and the right day on arrival, rather than making you find them.
 */
export function todayPosition(
  plan: Pick<StudyPlan, 'startDate' | 'weeks'>,
  now = Date.now(),
): PlanPosition | null {
  // the same 6am boundary a game is filed by: at one in the morning you are still on
  // yesterday's day of the plan, which is the one the late session belongs to
  const key = chessDayKey(now)

  for (let week = 0; week < plan.weeks.length; week++) {
    for (let day = 0; day < plan.weeks[week].days.length; day++) {
      if (dayKey(dayDate(plan, week, day)) === key) return { week, day }
    }
  }
  return null
}

/* --------------------------------------------------------------------- games */

/**
 * The games you played on a given day, oldest first.
 *
 * Matched on when the game was *played*, not when it was reviewed. A day of a plan asks
 * you to play two rapid games, so the games that answer it are the ones played that day —
 * and a game played on Monday and taken apart on Tuesday belongs under Monday, where the
 * task was. Reviewing it later does not move it.
 *
 * Nothing links a game to a plan: the day knows its date and a game knows when it was
 * played, so the two meet without either storing the other. Nothing has to be kept in
 * step when a plan is edited or a game is reviewed again.
 */
export function gamesOn(games: GameRecord[], ms: number): GameRecord[] {
  const key = dayKey(ms)
  return games
    .filter(game => chessDayKey(game.playedAt) === key)
    .sort((a, b) => a.playedAt - b.playedAt)
}

/** How many of a day's games you have taken apart, for the day's own heading. */
export function reviewedCount(games: GameRecord[]): number {
  return games.filter(hasReview).length
}

/* -------------------------------------------------------------------- scores */

export interface ScoreTotal {
  /** The task as written on the first day that scored it. */
  text: string
  /** Points scored, out of the points the marked exercises were worth. */
  got: number
  of: number
  /** Every day with wrong ones, and which. */
  review: { at: number; review: string }[]
}

/**
 * The scores of a plan added up per task, matched by the task's words — which is how a
 * template's "1001 exercises ×20" on forty days becomes one row. In the order first
 * scored. Only days that are on the plan count; a day showing the template has none.
 */
export function scoreTotals(plan: Pick<StudyPlan, 'weeks' | 'startDate'>): ScoreTotal[] {
  const totals = new Map<string, ScoreTotal>()

  plan.weeks.forEach((week, weekIndex) => {
    week.days.forEach((day, dayIndex) => {
      for (const task of day.tasks) {
        const summary = scoreSummary(task.score)
        if (!summary) continue
        const key = task.text.trim().replace(/\s+/g, ' ').toLowerCase()
        const total = totals.get(key) ?? { text: task.text.trim(), got: 0, of: 0, review: [] }
        total.got += summary.got
        total.of += summary.of
        if (summary.wrong.length > 0) {
          total.review.push({
            at: dayDate(plan, weekIndex, dayIndex),
            review: summary.wrong.join(', '),
          })
        }
        totals.set(key, total)
      }
    })
  })

  return [...totals.values()]
}

/* ------------------------------------------------------------------ building */

/**
 * A task from a template line. A trailing `×5` or `x5` is how many of the thing there
 * are, so "solve puzzles ×5" is one task you tick five times rather than five tasks.
 */
export function parseTaskLine(line: string): PlanTask | null {
  const trimmed = line.trim()
  if (trimmed.length === 0) return null

  const match = trimmed.match(/^(.*?)\s*[x×]\s*(\d{1,3})$/i)
  if (match && match[1].trim().length > 0) {
    return { text: match[1].trim(), target: Math.max(1, Number(match[2])), done: 0 }
  }

  return { text: trimmed, target: 1, done: 0 }
}

/** A week of empty days carrying the template. */
export function buildWeek(tasks: PlanTask[], days = DAYS_PER_WEEK): PlanWeek {
  return {
    name: '',
    days: Array.from({ length: Math.max(1, days) }, () => ({
      tasks: tasks.map(blankTask),
      note: '',
    })),
  }
}

/**
 * A new plan: a template week, and weeks of days with nothing on them.
 *
 * It used to copy one list of tasks onto all eighty-four days, which is what the
 * template replaced — so a plan written that way arrived already materialised, every
 * day of it stored and none of them inheriting. Now the days are empty and the template
 * is what they are shown through, which is the state a plan should start in: nothing
 * has been said about any of it yet.
 *
 * A plan created with no template is perfectly legal and is simply empty. That is the
 * honest reading of having typed nothing in, and the template can be filled in later.
 */
export function buildPlan(input: {
  name: string
  startDate: number
  weeks: number
  template?: PlanTemplateDay[]
}): NewStudyPlan {
  const weeks = Math.max(1, Math.min(Math.round(input.weeks), MAX_PLAN_WEEKS))
  const template = normalizeTemplate(input.template)

  const plan: NewStudyPlan = {
    name: input.name.trim(),
    startDate: startOfDay(input.startDate),
    weeks: Array.from({ length: weeks }, () => buildWeek([])),
    createdAt: Date.now(),
  }

  if (template) plan.template = template
  return plan
}

/**
 * What a new week should start with.
 *
 * Nothing at all where the plan has a template, because a day with nothing of its own
 * is shown through it — so copying the last week's tasks in would materialise all seven
 * days of a week nobody has reached yet, and the template would stop reaching them.
 *
 * Without one it is the old answer: whatever the last week asks for, uncounted. A plan
 * written before templates existed goes on behaving exactly as it did.
 */
export function templateFrom(plan: Pick<StudyPlan, 'weeks' | 'template'>): PlanTask[] {
  if (plan.template) return []

  const last = plan.weeks[plan.weeks.length - 1]
  const day = last?.days.find(entry => entry.tasks.length > 0)
  return (day?.tasks ?? []).map(blankTask)
}

/* ------------------------------------------------------------------- editing */

/** One task, said in the only terms that identify it: which day, and where in it. */
export interface TaskAt {
  week: number
  day: number
  index: number
}

export function sameTaskAt(a: TaskAt, b: TaskAt): boolean {
  return a.week === b.week && a.day === b.day && a.index === b.index
}

/**
 * Whether a gap is somewhere the task is not already.
 *
 * Within one day the gap above a task and the gap below it are both where it already is,
 * so two of the gaps on offer are not moves at all. This is here rather than in the drag
 * because it is a fact about moving a task: `moveTask` answers such a drop with the plan
 * it was given, and the drag draws no line for it, and those must be the same rule or the
 * page promises a move it will not make.
 *
 * It is the cheap half of the answer. A gap past the end of the day it is read against is
 * also not a move when the task is already last, and only `moveTask` knows that, because
 * only it has the day to clamp against.
 */
export function wouldMoveTask(from: TaskAt, to: TaskAt): boolean {
  if (from.week !== to.week || from.day !== to.day) return true
  return to.index !== from.index && to.index !== from.index + 1
}

/**
 * A task picked up in one place and put down in another, within a day or across days.
 *
 * `to.index` is an **insertion point read off the list as it is drawn** — the gap above
 * the task at that index — and not a destination slot. Those differ by one as soon as
 * the task comes out of the same day, because everything after it shifts up: dragging
 * the first task into the gap below the second is `to.index === 2` against a `from.index`
 * of 0, and inserting at 2 in the shortened list would put it back where it started.
 * Getting that wrong is the reorder bug every list makes once.
 *
 * The task record moves whole, counts included, because that is what it is: a task you
 * had done three of, moved to Thursday, is three done on Thursday. The plan's own total
 * cannot change, which is the check worth having.
 *
 * Out-of-range weeks, days and indices are clamped rather than refused — the drop target
 * is read off the DOM, and a folded day reports an append past the rows it is not
 * drawing — so no caller has to range-check first. A move that would change nothing
 * returns the plan it was given, so a press that went nowhere leaves nothing to save.
 */
export function moveTask(plan: StudyPlan, from: TaskAt, to: TaskAt): StudyPlan {
  if (!wouldMoveTask(from, to)) return plan

  /*
    Both days are read **resolved**, because the rows the pointer was aimed at are the
    ones the screen drew — and on a day still showing the template those are not in the
    document at all. Unresolved, dragging out of such a day would find no task at the
    index and dragging into one would append to an empty list, dropping everything the
    template was putting there.

    Resolving them is also what makes both days real, which is correct: a task moved off
    Monday and onto Tuesday is something said about each of them.
  */
  const source = resolveDay(
    plan.weeks[from.week]?.days[from.day] ?? { tasks: [], note: '' },
    templateFor(plan, from.day, from.week),
  )
  const target = resolveDay(
    plan.weeks[to.week]?.days[to.day] ?? { tasks: [], note: '' },
    templateFor(plan, to.day, to.week),
  )

  const task = source.tasks[from.index]
  if (!plan.weeks[from.week]?.days[from.day] || !plan.weeks[to.week]?.days[to.day]) return plan
  if (!task) return plan

  const sameDay = from.week === to.week && from.day === to.day
  const gap = Math.max(0, Math.min(to.index, target.tasks.length))
  const at = sameDay && gap > from.index ? gap - 1 : gap
  if (sameDay && at === from.index) return plan

  return {
    ...plan,
    weeks: plan.weeks.map((week, w) => {
      if (w !== from.week && w !== to.week) return week

      return {
        ...week,
        days: week.days.map((day, d) => {
          const takeFrom = w === from.week && d === from.day
          const giveTo = w === to.week && d === to.day
          if (!takeFrom && !giveTo) return day

          // the resolved copies, so a day that was showing the template is written whole
          let tasks = (takeFrom ? source : target).tasks
          if (takeFrom) tasks = tasks.filter((_, i) => i !== from.index)
          if (giveTo) tasks = [...tasks.slice(0, at), task, ...tasks.slice(at)]
          return { ...day, tasks }
        }),
      }
    }),
  }
}

/* ------------------------------------------------------------ saving one day */

/** Whether a day differs from the copy Firestore has. */
export function dayChanged(a: PlanDay | undefined, b: PlanDay | undefined): boolean {
  return JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)
}

/**
 * The stored plan with one day replaced, for saving that day and nothing else.
 *
 * The whole document still goes to Firestore — a plan is one document and a day is an
 * entry two arrays deep, so there is nothing smaller to write. What makes it a partial
 * save is *what* is written: the server's own copy with this one day put into it, so
 * every other edit on the device stays a draft and nothing you were still in the middle
 * of is committed by a press you made somewhere else.
 *
 * **The plan's shape is the plan's**, taken from the baseline and left alone: how many
 * weeks there are, how many days each holds, what the weeks are called. Changing any of
 * that is a change to the plan rather than to a day, and belongs to Save changes.
 *
 * Null where the baseline has no such day, which is a week added on this device and not
 * yet saved. The exercise sheet inserts an exercise the server has never seen, and this
 * cannot do the same thing: an exercise is a leaf, so inserting it commits only itself,
 * while a week is seven days and inserting one would commit six you had not pressed.
 */
export function planWithDay(
  stored: NewStudyPlan,
  at: PlanPosition,
  day: PlanDay,
): NewStudyPlan | null {
  if (!stored.weeks[at.week]?.days[at.day]) return null

  return {
    ...stored,
    weeks: stored.weeks.map((week, w) =>
      w !== at.week
        ? week
        : {
            ...week,
            days: week.days.map((entry, d) => (d === at.day ? day : entry)),
          },
    ),
  }
}
