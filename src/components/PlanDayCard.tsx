'use client'

import { useMemo, useState } from 'react'
import {
  gamesOn,
  reviewedCount,
  taskComplete,
  taskMissed,
  withMissed,
  withTaskNote,
  withTaskScore,
  scoreSummary,
  type TaskAt,
} from '@/lib/plan'
import { formatLongDay } from '@/lib/days'
import { openSync } from '@/lib/synced'
import { dropSlot, dropTarget, type TaskDragController } from '@/lib/use-task-drag'
import type { GameRecord, PlanDay, PlanTask } from '@/types/chess'
import Button from '@/components/Button'
import { Caption, Field } from '@/components/Label'
import PlanTaskScore from '@/components/PlanTaskScore'
import { SaveOne, UnsavedDot } from '@/components/Unsaved'
import { INPUT, TEXTAREA } from '@/components/ui'
import Icon from '@/components/ui/Icon'
import Info from '@/components/ui/Info'
import { Notice } from '@/components/ui/States'
import Tag from '@/components/ui/Tag'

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
      className={`absolute left-0 right-0 h-0.5 rounded-full bg-you ${
        edge === 'top' ? '-top-px' : '-bottom-px'
      }`}
    />
  )
}

/** Past this many, a box each would be a wall of them: the count is typed instead. */
const MAX_BOXES = 10

/**
 * How much of a task is done: a box for each one of it.
 *
 * Pressing a box says that many are done, so finishing five puzzles is one press on the
 * last, and pressing the last one done takes it back.
 */
function Boxes({ task, onDone }: { task: PlanTask; onDone: (update: (done: number, target: number) => number) => void }) {
  const missed = taskMissed(task)
  const name = task.text.trim() || 'this task'

  if (task.target > MAX_BOXES) {
    return (
      <input
        type="number"
        min={0}
        max={task.target}
        value={task.done}
        onChange={event => {
          const done = Math.round(Number(event.target.value) || 0)
          onDone((_, target) => Math.max(0, Math.min(target, done)))
        }}
        aria-label={`How many of ${name} are done`}
        className={`${INPUT} w-16 text-right`}
      />
    )
  }

  return (
    <span className="flex items-center gap-1 flex-wrap">
      {Array.from({ length: task.target }, (_, at) => {
        const done = at < task.done
        return (
          <button
            key={at}
            type="button"
            role="checkbox"
            aria-checked={done}
            aria-label={task.target === 1 ? name : `${name}, ${at + 1} of ${task.target}`}
            onClick={() => onDone(current => (current === at + 1 ? at : at + 1))}
            className={`w-[22px] h-[22px] max-nav:w-7 max-nav:h-7 rounded-tag border flex items-center justify-center transition-colors ${
              done
                ? 'bg-fill-win border-fill-win text-page'
                : missed
                  ? 'border-loss text-loss'
                  : 'border-line-strong hover:border-ink-3'
            }`}
          >
            {(done || missed) && <Icon name={done ? 'check' : 'close'} size="w-3.5 h-3.5" />}
          </button>
        )
      })}
    </span>
  )
}

/** One task: what it is, how many of it are done, and whatever was said about it. */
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
  /** A function of the current task: several presses can land in one React batch. */
  onPatch: (update: (current: PlanTask) => PlanTask) => void
  onRemove: () => void
}) {
  const complete = taskComplete(task)
  const missed = taskMissed(task)
  const name = task.text.trim() || 'this task'

  // decided once: derived, the box would vanish as you cleared its last character
  const [noting, setNoting] = useState(() => (task.note ?? '').length > 0)
  const [scoring, setScoring] = useState(() => task.score !== undefined)
  const [editing, setEditing] = useState(false)
  const summary = scoreSummary(task.score)

  return (
    <div
      {...dropSlot(at.index)}
      className={`relative flex flex-col gap-3 py-2.5 transition-opacity ${drag.isCarrying(at) ? 'opacity-30' : ''}`}
    >
      {insertBefore && <Gap edge="top" />}
      {insertAfter && <Gap edge="bottom" />}

      <div className="flex items-center gap-x-2.5 gap-y-1.5 max-nav:flex-wrap">
        {/* the grip is its own control because the row holds a text field; `touch-none` keeps
            a finger's drag from being taken as a scroll */}
        <button
          type="button"
          data-plan-grip=""
          aria-label={`Move ${name}`}
          title="Drag to another place or day, or press it and use the up and down keys"
          onPointerDown={event => drag.grab(at, task.text, event)}
          onKeyDown={event => {
            const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
            if (step === 0) return
            event.preventDefault()

            // rows are keyed by position, so the task's new row is already in the document:
            // focus follows it there and a second press moves the same task
            const row = event.currentTarget.closest('[data-plan-task]')
            const next = step < 0 ? row?.previousElementSibling : row?.nextElementSibling

            // one step down is the gap after the next task, which is two gaps along
            drag.move(at, { ...at, index: at.index + (step < 0 ? -1 : 2) })
            next?.querySelector<HTMLElement>('[data-plan-grip]')?.focus()
          }}
          className="w-5 h-7 -ml-1 shrink-0 flex items-center justify-center rounded-tag text-ink-3 hover:text-ink transition-colors cursor-grab active:cursor-grabbing touch-none"
        >
          <svg viewBox="0 0 6 10" aria-hidden="true" fill="currentColor" className="w-2 h-3.5">
            {[1.2, 5, 8.8].flatMap(y => [1.2, 4.8].map(x => <circle key={`${x}${y}`} cx={x} cy={y} r="0.9" />))}
          </svg>
        </button>

        <input
          value={task.text}
          onChange={event => {
            const text = event.target.value
            onPatch(current => ({ ...current, text }))
          }}
          placeholder="Something to do"
          aria-label="What to do"
          className={`flex-1 min-w-0 max-nav:basis-[calc(100%-5.5rem)] bg-transparent text-base max-nav:text-md placeholder:text-ink-3 ${
            complete || missed ? 'text-ink-3' : 'text-ink'
          }`}
        />

        <span className="flex items-center gap-2.5 max-nav:order-last max-nav:w-full max-nav:pl-6">
          <Boxes
            task={task}
            // saying how many are done says it happened, so it stops being marked as not done
            onDone={update =>
              onPatch(current => withMissed({ ...current, done: update(current.done, current.target) }, false))
            }
          />
          <span className={`min-w-[3.25rem] text-sm nav:text-right whitespace-nowrap ${missed ? 'text-loss' : 'text-ink-3'}`}>
            {missed ? 'Not done' : task.target > 1 ? `${task.done} of ${task.target}` : complete ? 'Done' : ''}
          </span>
        </span>

        <Button
          kind="quiet"
          size="sm"
          icon="edit"
          aria-expanded={editing}
          aria-label={`Change ${name}`}
          title="How many, not done, score, note, remove"
          onClick={() => setEditing(open => !open)}
        />
      </div>

      {summary && (
        <p className="pl-6 text-sm text-ink-2">
          {summary.got} of {summary.of} points, {summary.of === 0 ? 0 : Math.round((summary.got / summary.of) * 100)}%
          {summary.wrong.length > 0 && <span className="text-ink-3">. Wrong: {summary.wrong.join(', ')}</span>}
        </p>
      )}

      {editing && (
        <div className="pl-6 flex items-center gap-2 flex-wrap">
          <label className="flex items-center gap-2 text-sm text-ink-2 mr-1">
            How many
            <input
              type="number"
              min={1}
              max={999}
              value={task.target}
              onChange={event => {
                const target = Math.max(1, Math.min(999, Math.round(Number(event.target.value) || 1)))
                onPatch(current => ({ ...current, target, done: Math.min(current.done, target) }))
              }}
              className={`${INPUT} w-16 text-right`}
            />
          </label>
          <Button
            kind="default"
            size="sm"
            aria-pressed={missed}
            onClick={() => onPatch(current => withMissed(current, !taskMissed(current)))}
          >
            {missed ? 'Take “not done” off' : 'Mark as not done'}
          </Button>
          <Button
            kind="default"
            size="sm"
            onClick={() => {
              if (scoring) onPatch(current => withTaskScore(current, null))
              setScoring(open => !open)
            }}
          >
            {scoring ? 'Remove the score' : 'Score it'}
          </Button>
          <Button
            kind="default"
            size="sm"
            onClick={() => {
              if (noting) onPatch(current => withTaskNote(current, ''))
              setNoting(open => !open)
            }}
          >
            {noting ? 'Remove the note' : 'Add a note'}
          </Button>
          <Button kind="quiet" size="sm" icon="trash" onClick={onRemove}>
            Remove
          </Button>
        </div>
      )}

      {scoring && <PlanTaskScore task={task} onPatch={onPatch} />}

      {noting && (
        <div className="pl-6">
          <textarea
            value={task.note ?? ''}
            onChange={event => {
              const note = event.target.value
              onPatch(current => withTaskNote(current, note))
            }}
            rows={1}
            autoFocus={(task.note ?? '').length === 0}
            placeholder="How this one went"
            aria-label={`A note on ${name}`}
            className={TEXTAREA}
          />
        </div>
      )}
    </div>
  )
}

/**
 * The day that is open: what to do and how much of it is done, what you thought, and the
 * games you played. Those are not stored on it: a game and a day meet on the date.
 */
export default function PlanDayCard({
  week,
  index,
  day,
  fromTemplate,
  date,
  isToday,
  isAhead,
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
  /** Whether those tasks are the template's. The first thing you say about the day writes it. */
  fromTemplate: boolean
  date: number
  isToday: boolean
  /** Still to come, so there is nothing to say about the games played on it. */
  isAhead: boolean
  games: GameRecord[]
  /** One game as the app's lists draw it. */
  gameRow: (game: GameRecord) => React.ReactNode
  drag: TaskDragController
  save: DaySave
  /** Takes a function of the current day: two boxes ticked in one batch must both land. */
  onChange: (update: (current: PlanDay) => PlanDay) => void
}) {
  const played = useMemo(() => gamesOn(games, date), [games, date])
  const insertion = drag.insertionAt(week, index)
  const unsaved = save.unsaved(week, index)
  const savable = save.savable(week, index)

  return (
    // the whole day takes a drop, not only its rows: over the games, a task goes last
    <div
      {...dropTarget(week, index, day.tasks.length)}
      className="grid nav:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] gap-x-10 gap-y-6"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2.5 min-h-8 mb-1 flex-wrap">
          <h3 className="text-base font-semibold text-ink">{formatLongDay(date)}</h3>
          {isToday && <Tag tone="you">Today</Tag>}
          {fromTemplate && (
            <Tag title="From the template week. The first thing you change or tick makes these the day’s own.">
              From the template
            </Tag>
          )}
          <span className="ml-auto flex items-center gap-2.5">
            {unsaved && <UnsavedDot title="This day has changes that are only on this device" />}
            {(unsaved || save.saving(week, index) || save.justSaved(week, index)) && (
              <SaveOne
                onSave={() => save.save(week, index)}
                saving={save.saving(week, index)}
                disabled={!savable || !unsaved}
                title={
                  savable
                    ? 'Save this day, and leave the rest of the plan as it is'
                    : 'This week is new: press Save changes once, and its days save on their own after that'
                }
                saved={save.justSaved(week, index) && !unsaved}
              />
            )}
          </span>
        </div>

        <div className="divide-y divide-line">
          {day.tasks.map((task, taskIndex) => (
            <TaskRow
              key={taskIndex}
              at={{ week, day: index, index: taskIndex }}
              task={task}
              drag={drag}
              insertBefore={insertion === taskIndex}
              insertAfter={insertion === day.tasks.length && taskIndex === day.tasks.length - 1}
              onPatch={update =>
                onChange(current => ({
                  ...current,
                  tasks: current.tasks.map((entry, i) => (i === taskIndex ? update(entry) : entry)),
                }))
              }
              onRemove={() =>
                onChange(current => ({ ...current, tasks: current.tasks.filter((_, i) => i !== taskIndex) }))
              }
            />
          ))}
        </div>

        {/* a day with nothing in it has no row to hang the line off */}
        {day.tasks.length === 0 && insertion === 0 && (
          <span aria-hidden="true" className="block h-0.5 rounded-full bg-you" />
        )}

        <Button
          kind="quiet"
          size="sm"
          icon="plus"
          className="-ml-2.5 mt-1"
          onClick={() =>
            onChange(current => ({ ...current, tasks: [...current.tasks, { text: '', target: 1, done: 0 }] }))
          }
        >
          Add a task
        </Button>
      </div>

      <div className="min-w-0 flex flex-col gap-5">
        <Field label="Note on the day">
          <textarea
            value={day.note ?? ''}
            onChange={event => {
              const note = event.target.value
              onChange(current => ({ ...current, note }))
            }}
            rows={3}
            placeholder="How it went, and what to carry into tomorrow"
            className={TEXTAREA}
          />
        </Field>

        {!isAhead && (
          <div className="flex flex-col gap-2">
            <span>
              <Caption hint={played.length > 0 ? `${reviewedCount(played)} of ${played.length} reviewed` : undefined}>
                {isToday ? 'Games you played today' : 'Games you played that day'}
              </Caption>
              <Info label="Which games count as this day">
                A day runs from 6am to 6am, so a late session counts for the day it started in.
              </Info>
            </span>
            {played.length === 0 ? (
              <Notice
                action={
                  <Button kind="default" size="sm" onClick={openSync}>
                    Sync games
                  </Button>
                }
              >
                None synced yet.
              </Notice>
            ) : (
              <div className="border border-line rounded-control overflow-hidden">{played.map(game => gameRow(game))}</div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
