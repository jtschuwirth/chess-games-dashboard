'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  dayProgress,
  formatDay,
  gamesOn,
  isDaySettled,
  reviewedCount,
  taskComplete,
  taskMissed,
  withMissed,
  withTaskNote,
  withTaskScore,
  type TaskAt,
} from '@/lib/plan'
import { dropSlot, dropTarget, type TaskDragController } from '@/lib/use-task-drag'
import type { GameRecord, PlanDay, PlanTask, TaskScore } from '@/types/chess'
import { SaveOne, UnsavedDot } from '@/components/Unsaved'

/**
 * Saving one day and leaving the rest of the plan alone.
 *
 * One object threaded down rather than five props, the shape the drag controller
 * already takes: the page is the only thing that knows what Firestore has, and a week
 * is a pass-through for both.
 */
export interface DaySave {
  /** Whether this day differs from the copy Firestore has. */
  unsaved: (week: number, day: number) => boolean
  /** Whether it can be saved on its own — false in a week the server has never seen. */
  savable: (week: number, day: number) => boolean
  saving: (week: number, day: number) => boolean
  /** Whether this is the one just written, for the word that says so. */
  justSaved: (week: number, day: number) => boolean
  save: (week: number, day: number) => void
}

function StepButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string
  onClick: () => void
  disabled: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className="w-5 h-5 shrink-0 flex items-center justify-center rounded border border-zinc-800 text-zinc-500 hover:border-zinc-600 hover:text-zinc-200 transition-colors disabled:opacity-25 disabled:hover:border-zinc-800 leading-none text-xs"
    >
      {children}
    </button>
  )
}

/**
 * Where the task would land, drawn in the gap it would land in.
 *
 * Inside the row and absolutely placed, so nothing moves: a marker inserted *between*
 * the rows would push everything below it down as the pointer crossed each boundary,
 * which changes the very rectangles the drop target is being measured from and leaves
 * the line flickering between two gaps.
 */
function Gap({ edge }: { edge: 'top' | 'bottom' }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute left-0 right-0 h-0.5 rounded-full bg-sky-400 ${
        edge === 'top' ? '-top-1' : '-bottom-1'
      }`}
    />
  )
}

/**
 * The grip, drawn rather than typed.
 *
 * `⠿` is the conventional glyph and is a glyph: the board already learned here that a
 * character renders differently per font and can render as nothing at all, and a missing
 * box on the one control you are trying to find is worse than anywhere else. Six circles
 * in their own `viewBox` scale with the row and look the same everywhere.
 */
function GripDots() {
  return (
    <svg viewBox="0 0 6 10" aria-hidden="true" fill="currentColor" className="w-1.5 h-2.5">
      <circle cx="1.2" cy="1.2" r="0.9" />
      <circle cx="4.8" cy="1.2" r="0.9" />
      <circle cx="1.2" cy="5" r="0.9" />
      <circle cx="4.8" cy="5" r="0.9" />
      <circle cx="1.2" cy="8.8" r="0.9" />
      <circle cx="4.8" cy="8.8" r="0.9" />
    </svg>
  )
}

/**
 * One task, which is a count rather than a tick.
 *
 * Most of what a plan asks for comes in quantities — five puzzles, two rapid games — and
 * three of five is neither done nor not done. A task of one is still an ordinary
 * checkbox, so the common case keeps its single click and the stepper only appears where
 * there is something to step through.
 *
 * The box completes or clears the whole thing and the stepper moves one at a time.
 * Having the box advance by one instead would make finishing a five-puzzle task five
 * clicks and leave no way to say "all of it, done".
 */
function TaskRow({
  at,
  task,
  drag,
  insertBefore,
  insertAfter,
  onPatch,
  onRemove,
}: {
  /** Which day this row is in and where in it, which is what a drop needs to say. */
  at: TaskAt
  task: PlanTask
  drag: TaskDragController
  insertBefore: boolean
  insertAfter: boolean
  /**
   * A function of the current task, not a finished one. Three clicks on `+` in the same
   * React batch would otherwise all read `done` from the same render and all set it to
   * one — which is exactly what they did: three clicks moved a count from 0 to 1.
   */
  onPatch: (update: (current: PlanTask) => PlanTask) => void
  onRemove: () => void
}) {
  const complete = taskComplete(task)
  const missed = taskMissed(task)
  const counted = task.target > 1
  const carried = drag.isCarrying(at)

  /*
    Open where something is written, and decided once rather than derived every render.
    Derived, the field would vanish under your hands the moment you cleared the last
    character of it — which is the rule a finished week and the review form's tag picker
    both already follow, written down twice because it has been got wrong twice.
  */
  const [noting, setNoting] = useState(() => (task.note ?? '').length > 0)
  const [scoring, setScoring] = useState(() => task.score !== undefined)
  const score = task.score
  const tried = score ? score.right + score.wrong : 0
  const setScore = (patch: Partial<TaskScore>) =>
    onPatch(current =>
      withTaskScore(current, { right: 0, wrong: 0, ...current.score, ...patch }),
    )

  return (
    /*
      A column, so the note sits under the row rather than inside it. The drop slot stays
      on the outside: a task and what you wrote about it are one thing to drag, and
      `gapAt` measures this element's own middle, so a row with a note is simply a taller
      target rather than a second one.
    */
    <div
      {...dropSlot(at.index)}
      className={`relative flex flex-col gap-1 group/task transition-opacity ${
        carried ? 'opacity-30' : ''
      }`}
    >
      {insertBefore && <Gap edge="top" />}
      {insertAfter && <Gap edge="bottom" />}

      {/* on a phone the text gets a line to itself and the controls go under it */}
      <div className="flex items-center gap-2.5 max-sm:flex-wrap max-sm:justify-end max-sm:gap-x-2 max-sm:gap-y-1">

      {/*
        The grip is its own control because the row cannot be one: the middle of it is a
        text field, and dragging from a text field is selecting text.

        `touch-none` is what makes a finger work. Without it the browser claims the
        gesture as a scroll before the second move arrives and cancels the drag.
      */}
      <button
        type="button"
        data-plan-grip=""
        aria-label={`Move ${task.text.trim() || 'this task'}`}
        title="Drag to move this task, or press it and use ↑ ↓"
        onPointerDown={event => drag.grab(at, task.text, event)}
        onKeyDown={event => {
          const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
          if (step === 0) return
          event.preventDefault()

          /*
            The row that will hold this task is the sibling it is heading for, and it is
            in the document already — rows are keyed by position, so the elements stay
            put and only their contents change. Focusing it after the move keeps a second
            press on the same task instead of on whichever task slid into the old slot,
            which is the index-captured-by-the-render trap `moveExercise` writes down.
            A press at either end finds no sibling, and the move is a no-op anyway.
          */
          const row = event.currentTarget.parentElement
          const next = step < 0 ? row?.previousElementSibling : row?.nextElementSibling

          // one step down is the gap *after* the next task, which is two gaps along
          drag.move(at, { ...at, index: at.index + (step < 0 ? -1 : 2) })
          next?.querySelector<HTMLElement>('[data-plan-grip]')?.focus()
        }}
        className="w-3 h-5 shrink-0 flex items-center justify-center text-zinc-700 hover:text-zinc-300 focus-visible:text-zinc-300 transition-colors cursor-grab active:cursor-grabbing touch-none outline-none"
      >
        <GripDots />
      </button>

      <button
        type="button"
        role="checkbox"
        aria-checked={complete}
        aria-label={task.text || 'Task'}
        onClick={() =>
          // ticking it says it happened, so it cannot still be marked as not having
          onPatch(current =>
            withMissed({ ...current, done: taskComplete(current) ? 0 : current.target }, false),
          )
        }
        title={counted ? (complete ? 'Clear all of them' : 'Mark them all done') : undefined}
        className={`w-4 h-4 shrink-0 rounded border flex items-center justify-center text-[10px] leading-none transition-colors ${
          complete
            ? 'bg-emerald-500/80 border-emerald-500/80 text-zinc-950'
            : missed
              ? 'border-red-600/70 text-red-400'
              : task.done > 0
                ? 'border-emerald-600/60 text-emerald-500/80'
                : 'border-zinc-700 hover:border-zinc-500'
        }`}
      >
        {complete ? '✓' : missed ? '✕' : task.done > 0 ? '•' : ''}
      </button>

      <input
        value={task.text}
        onChange={event => {
          const text = event.target.value
          onPatch(current => ({ ...current, text }))
        }}
        placeholder="something to do"
        className={`flex-1 max-sm:basis-[calc(100%-4rem)] min-w-0 bg-transparent outline-none text-sm placeholder:text-zinc-700 ${
          complete ? 'text-zinc-600 line-through' : missed ? 'text-red-400' : 'text-zinc-200'
        }`}
      />

      {counted && (
        <div className="flex items-center gap-1 shrink-0">
          <StepButton
            label="One fewer done"
            onClick={() => onPatch(current => ({ ...current, done: Math.max(0, current.done - 1) }))}
            disabled={task.done === 0}
          >
            −
          </StepButton>
          <span
            className={`text-xs font-mono w-9 text-center tabular-nums ${
              complete ? 'text-emerald-400' : 'text-zinc-400'
            }`}
          >
            {task.done}/{task.target}
          </span>
          <StepButton
            label="One more done"
            onClick={() =>
              onPatch(current => ({
                ...current,
                done: Math.min(current.target, current.done + 1),
              }))
            }
            disabled={complete}
          >
            +
          </StepButton>
        </div>
      )}

      {tried > 0 && (
        <span
          className="text-xs font-mono tabular-nums shrink-0"
          title={`${score!.right} right, ${score!.wrong} wrong`}
        >
          <span className="text-emerald-400">{score!.right}</span>
          <span className="text-zinc-600">/</span>
          <span className="text-zinc-400">{tried}</span>
          <span className="text-zinc-600"> · {Math.round((score!.right / tried) * 100)}%</span>
        </span>
      )}

      {/* how many there are of this task — muted, because it is set once and then read */}
      <label className="flex items-center gap-0.5 shrink-0" title="How many of these in a day">
        <span className="text-[10px] text-zinc-700">×</span>
        <input
          type="number"
          min={1}
          max={999}
          value={task.target}
          onChange={event => {
            const target = Math.max(1, Math.min(999, Math.round(Number(event.target.value) || 1)))
            onPatch(current => ({ ...current, target, done: Math.min(current.done, target) }))
          }}
          aria-label="How many of this task in a day"
          className="w-8 bg-transparent text-xs text-zinc-600 focus:text-zinc-200 outline-none text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
      </label>

      {/*
        Not done, which is a thing you say rather than a thing left unsaid.

        An untouched task and a skipped one read the same — `0 of 2` — so the evening
        that disappeared could not be written down. It is also what makes a day showing
        the template real: saying "I did not do this" is as much a thing to say about a
        Monday as having done it, and the day is written either way.

        It stays visible once set, like the ✎, because the control that clears it must
        not be the one that vanishes when the pointer leaves.
      */}
      <button
        type="button"
        onClick={() => onPatch(current => withMissed(current, !taskMissed(current)))}
        title={missed ? 'No longer marked as missed' : 'Mark this one as not done'}
        aria-label={missed ? 'No longer marked as missed' : 'Mark this one as not done'}
        aria-pressed={missed}
        className={`text-xs transition-colors shrink-0 focus:opacity-100 pointer-coarse:p-2 ${
          missed
            ? 'text-red-400 hover:text-red-300'
            : 'text-zinc-700 hover:text-red-400 opacity-0 pointer-coarse:opacity-100 group-hover/task:opacity-100'
        }`}
      >
        ⊘
      </button>

      {/*
        Beside the ✕ and drawn like it, because they are the same kind of control: a
        thing you do to the row occasionally. It stays visible while a note is open, or
        the one control that closes it would disappear as soon as the pointer left.
      */}
      <button
        type="button"
        onClick={() => {
          if (scoring) onPatch(current => withTaskScore(current, null))
          setScoring(open => !open)
        }}
        title={scoring ? 'Drop the score' : 'Score it: how many right and wrong'}
        aria-label={scoring ? 'Drop the score' : 'Score it: how many right and wrong'}
        aria-expanded={scoring}
        className={`text-[11px] font-mono transition-colors shrink-0 focus:opacity-100 pointer-coarse:p-2 ${
          scoring
            ? 'text-zinc-500 hover:text-zinc-200'
            : 'text-zinc-700 hover:text-zinc-300 opacity-0 pointer-coarse:opacity-100 group-hover/task:opacity-100'
        }`}
      >
        ±
      </button>

      <button
        type="button"
        onClick={() => {
          if (noting) onPatch(current => withTaskNote(current, ''))
          setNoting(open => !open)
        }}
        title={noting ? 'Drop the note' : 'Write how this one went'}
        aria-label={noting ? 'Drop the note' : 'Write how this one went'}
        aria-expanded={noting}
        className={`text-xs transition-colors shrink-0 focus:opacity-100 pointer-coarse:p-2 ${
          noting
            ? 'text-zinc-500 hover:text-zinc-200'
            : 'text-zinc-700 hover:text-zinc-300 opacity-0 pointer-coarse:opacity-100 group-hover/task:opacity-100'
        }`}
      >
        ✎
      </button>

      <button
        type="button"
        onClick={onRemove}
        title="Remove this task"
        aria-label="Remove this task"
        className="text-xs text-zinc-700 hover:text-red-400 transition-colors pointer-coarse:p-2 opacity-0 pointer-coarse:opacity-100 group-hover/task:opacity-100 focus:opacity-100 shrink-0"
      >
        ✕
      </button>
      </div>

      {/*
        The day's own box, one level in. It was a single line on the reasoning that a
        task's note is a figure and the day's is the paragraph — and that was drawing a
        distinction the writing does not have: what you want to say about the chapter
        test you just failed is as long as what you want to say about the evening, and a
        one-line field quietly asks you not to say it.

        So the same control, with the same `resize-y` for when two rows are not enough.
        It opens at one row rather than the day's two, which is the only part of the
        distinction worth keeping: several of these can be open on one card, and the day
        has exactly one.

        Indented to the task's own text rather than the card's edge, so it reads as
        belonging to the row above it instead of to the day.
      */}
      {scoring && (
        <div className="ml-[1.625rem] mr-6 flex items-center gap-x-3 gap-y-1.5 flex-wrap text-xs">
          <label className="flex items-center gap-1.5 text-emerald-400">
            right
            <input
              type="number"
              min={0}
              value={score?.right ?? 0}
              onChange={event => setScore({ right: Number(event.target.value) })}
              autoFocus={score === undefined}
              className="w-14 bg-zinc-950 border border-zinc-800 rounded-md px-2 py-1 text-zinc-100 outline-none focus:border-zinc-600 tabular-nums"
            />
          </label>
          <label className="flex items-center gap-1.5 text-red-400">
            wrong
            <input
              type="number"
              min={0}
              value={score?.wrong ?? 0}
              onChange={event => setScore({ wrong: Number(event.target.value) })}
              className="w-14 bg-zinc-950 border border-zinc-800 rounded-md px-2 py-1 text-zinc-100 outline-none focus:border-zinc-600 tabular-nums"
            />
          </label>
          <input
            value={score?.which ?? ''}
            onChange={event => setScore({ which: event.target.value })}
            placeholder="which: 121-140"
            aria-label="Which exercises"
            className="w-32 bg-zinc-950 border border-zinc-800 rounded-md px-2 py-1 text-zinc-100 outline-none focus:border-zinc-600 placeholder:text-zinc-600"
          />
          <input
            value={score?.review ?? ''}
            onChange={event => setScore({ review: event.target.value })}
            placeholder="wrong ones: 124, 131"
            aria-label="Which ones went wrong"
            className="flex-1 min-w-32 bg-zinc-950 border border-zinc-800 rounded-md px-2 py-1 text-zinc-100 outline-none focus:border-zinc-600 placeholder:text-zinc-600"
          />
        </div>
      )}

      {noting && (
        <textarea
          value={task.note ?? ''}
          onChange={event => {
            const note = event.target.value
            onPatch(current => withTaskNote(current, note))
          }}
          rows={1}
          autoFocus={(task.note ?? '').length === 0}
          placeholder="How this one went"
          aria-label={`A note on ${task.text.trim() || 'this task'}`}
          className="ml-[1.625rem] mr-6 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-200 outline-none focus:border-zinc-600 placeholder:text-zinc-600 resize-y"
        />
      )}
    </div>
  )
}

/**
 * One day of a plan: what to do, whether you did it, what you thought, and what you
 * wrote up.
 *
 * The reviews are not stored on the day. The day knows its date and a review knows when
 * it was written, so they meet on the date — which means a review turns up here by
 * itself, and nothing has to be kept in step when the plan is edited or a game is
 * reviewed again.
 */
export default function PlanDayCard({
  week,
  index,
  day,
  fromTemplate,
  date,
  isToday,
  games,
  gameRow,
  drag,
  save,
  onChange,
}: {
  /** Which week this day belongs to, since a task can be dragged out of it into another. */
  week: number
  index: number
  /** Already resolved: the day's own tasks, or the template's where it has none. */
  day: PlanDay
  /**
   * Whether those tasks are the template's rather than this day's.
   *
   * Only the header says so. The controls are deliberately identical either way — a
   * template day is a real day you have not said anything about yet, and the first
   * thing you say writes it.
   */
  fromTemplate: boolean
  date: number
  isToday: boolean
  games: GameRecord[]
  /** One game as the dashboard's list draws it, so a day's games read the same there. */
  gameRow: (game: GameRecord) => React.ReactNode
  drag: TaskDragController
  /** Writing this day by itself, which is how a day's work is kept without the rest. */
  save: DaySave
  /**
   * Takes a function of the current day rather than a finished day. Two boxes ticked in
   * the same React batch would otherwise both be computed from the same stale `day`
   * prop, and the second would quietly undo the first — which it did.
   */
  onChange: (update: (current: PlanDay) => PlanDay) => void
}) {
  /**
   * Decided once, on arrival: a day you have already finished starts folded, so what is
   * left to do is what you see. After that it is plain state.
   *
   * Deriving it on every render instead would read well and behave badly — ticking the
   * last box of a day would fold the card away under your hand, which is the same trap
   * the review form's tag picker fell into when it derived "open" from "has no tags yet".
   */
  /*
    Folded on arrival once there is nothing left to write down — which is *settled*
    rather than complete. A day where you did three things and deliberately skipped the
    fourth never reads `7/7`, so under completeness it stayed open for ever, sitting
    among the days still asking something of you when it was the one day that was not.

    Decided once, in a lazy initialiser: derived every render it would fold away under
    your hands as you marked the last task, which is the rule the review form's tag
    picker wrote down.
  */
  const [open, setOpen] = useState(() => isToday || !isDaySettled(day))


  const { done, total } = dayProgress(day)
  const played = useMemo(() => gamesOn(games, date), [games, date])

  /** Where a carried task would land in this day, or null when it would not land here. */
  const insertion = drag.insertionAt(week, index)

  const unsaved = save.unsaved(week, index)
  const savable = save.savable(week, index)
  const saving = save.saving(week, index)

  function patchTask(taskIndex: number, update: (current: PlanTask) => PlanTask) {
    onChange(current => ({
      ...current,
      tasks: current.tasks.map((task, i) => (i === taskIndex ? update(task) : task)),
    }))
  }

  return (
    /*
      The whole card is the drop target, not the task list: a folded day draws no rows
      and is still somewhere to put a task, and over the games below the tasks the
      forgiving answer — append — is also the right one. The count is on the card for
      the folded case, where there is nothing in the page to measure against.
    */
    <section
      {...dropTarget(week, index, day.tasks.length)}
      className={`border rounded-xl bg-zinc-900 transition-colors ${
        insertion === null ? 'border-zinc-800' : 'border-sky-500/50 ring-1 ring-sky-500/30'
      }`}
    >
      {/* wrapping rather than overflowing: on a phone the date, the count, the dot and
          the button do not fit beside each other on one line */}
      <div className="flex items-center gap-3 px-4 py-3 flex-wrap">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={open ? `Fold day ${index + 1} away` : `Open day ${index + 1}`}
          title={open ? `Fold day ${index + 1} away` : `Open day ${index + 1}`}
          className="w-5 h-5 shrink-0 flex items-center justify-center rounded border border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-100 transition-colors leading-none"
        >
          {open ? '−' : '+'}
        </button>

        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="flex items-baseline gap-3 flex-1 min-w-0 text-left"
        >
          <h2 className="text-sm font-semibold text-zinc-100 shrink-0">day {index + 1}</h2>
          <span className="text-xs text-zinc-500 shrink-0">{formatDay(date)}</span>
          {isToday && (
            <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded border bg-emerald-500/15 text-emerald-300 border-emerald-500/30 shrink-0">
              today
            </span>
          )}
          {/*
            The one thing the controls cannot say, since they behave identically either
            way: these tasks are the template's and this day is not in the plan yet.
            Quiet, because it is the normal state of most of a plan.
          */}
          {fromTemplate && (
            <span
              className="text-[10px] uppercase tracking-wide text-zinc-600 shrink-0"
              title="Shown from the template week. Tick, change or mark one and this day is written."
            >
              template
            </span>
          )}
        </button>

        <span className="text-xs font-mono text-zinc-600 shrink-0">
          {done}/{total}
        </span>

        {/*
          A dot rather than a word, the sheet's rule: a plan is eighty-four days and
          "unsaved" written out on each of them is a column of noise. It shows folded as
          well as open, because what you want at a glance is which days are still only
          on this device.
        */}
        {unsaved && (
          <UnsavedDot title={
              savable
                ? 'This day has changes that are not saved'
                : 'This day has changes that are not saved, and its week is new'
            } />
        )}

        {open && (
          <SaveOne
            onSave={() => save.save(week, index)}
            saving={saving}
            disabled={!savable || !unsaved}
            title={
              savable
                ? 'Save this day, and leave the rest of the plan as it is'
                : 'This week has not been saved yet — press Save changes once, and days save on their own after that'
            }
            saved={save.justSaved(week, index) && !unsaved}
          />
        )}
      </div>

      {open && (
        <div className="px-4 pb-4 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            {/*
              The box and the text are siblings, not a text field inside a button:
              interactive content nested in a button is invalid, and it made clicking
              into the text to edit it tick the box instead.
            */}
            {day.tasks.map((task, taskIndex) => (
              <TaskRow
                key={taskIndex}
                at={{ week, day: index, index: taskIndex }}
                task={task}
                drag={drag}
                insertBefore={insertion === taskIndex}
                insertAfter={insertion === day.tasks.length && taskIndex === day.tasks.length - 1}
                onPatch={update => patchTask(taskIndex, update)}
                onRemove={() =>
                  onChange(current => ({
                    ...current,
                    tasks: current.tasks.filter((_, i) => i !== taskIndex),
                  }))
                }
              />
            ))}

            {/* a day with nothing in it has no row to hang the line off */}
            {day.tasks.length === 0 && insertion === 0 && (
              <span aria-hidden="true" className="h-0.5 rounded-full bg-sky-400" />
            )}

            <button
              type="button"
              onClick={() =>
                onChange(current => ({
                  ...current,
                  tasks: [...current.tasks, { text: '', target: 1, done: 0 }],
                }))
              }
              className="self-start text-xs text-zinc-600 hover:text-zinc-300 transition-colors mt-1"
            >
              + Add a task
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs uppercase tracking-wide text-zinc-500">Note</span>
            {/*
              Written into the plan on every keystroke, not debounced into it. The debounce
              was there so a held key did not queue a write per character — which mattered
              when a change went straight to Firestore and does not now that it goes to a
              draft on the device. It also meant the last 800ms of typing lived nowhere but
              this textarea, so switching app mid-sentence lost it, which is the whole
              complaint.
            */}
            <textarea
              value={day.note ?? ''}
              onChange={event => {
                const note = event.target.value
                onChange(current => ({ ...current, note }))
              }}
              rows={2}
              placeholder="How it went, and what to carry into tomorrow"
              className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-600 placeholder:text-zinc-600 resize-y"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span
              className="text-xs uppercase tracking-wide text-zinc-500"
              title="A day runs 6am to 6am, so a late session counts against the day it started in"
            >
              Played this day
              {played.length > 0 && (
                <span className="normal-case tracking-normal text-zinc-700">
                  {' '}
                  · {reviewedCount(played)} of {played.length} reviewed
                </span>
              )}
            </span>

            {played.length === 0 ? (
              <p className="text-xs text-zinc-600">
                Nothing played on {formatDay(date)}.{' '}
                <Link
                  href="/dashboard"
                  className="underline decoration-zinc-700 hover:decoration-zinc-400"
                >
                  Sync your games
                </Link>
                .
              </p>
            ) : (
              <div className="-mx-2 flex flex-col divide-y divide-zinc-800 border border-zinc-800 rounded-xl overflow-hidden">
                {played.map(game => gameRow(game))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
