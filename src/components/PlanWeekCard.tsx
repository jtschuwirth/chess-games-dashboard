'use client'

import { useState } from 'react'
import Button from '@/components/Button'
import ConfirmDelete from '@/components/ConfirmDelete'
import { Field } from '@/components/Label'
import Modal from '@/components/Modal'
import PlanDayCard, { type DaySave } from '@/components/PlanDayCard'
import PlanFocusNote from '@/components/PlanFocusNote'
import { WeekRatings } from '@/components/PlanRatings'
import Panel from '@/components/Section'
import { UnsavedDot } from '@/components/Unsaved'
import { INPUT } from '@/components/ui'
import { Progress } from '@/components/ui/Figures'
import Icon from '@/components/ui/Icon'
import Tag from '@/components/ui/Tag'
import { formatDay } from '@/lib/days'
import {
  dayDate,
  dayProgress,
  inheritsTemplate,
  isDaySettled,
  resolveDay,
  sprintOf,
  templateFor,
  weekLabel,
  weekProgress,
  weekRange,
  weekTemplateOf,
  type PlanPosition,
} from '@/lib/plan'
import { STUDY_TAG_SWATCH, type StudyTagColor } from '@/lib/study-tags'
import type { RatingHistory } from '@/lib/rating-history'
import { dropTarget, type TaskDragController } from '@/lib/use-task-drag'
import type { GameRecord, PlanFocus, PlanWeek, StudyPlan } from '@/types/chess'

interface WeekProps {
  plan: StudyPlan
  index: number
  games: GameRecord[]
  gameRow: (game: GameRecord) => React.ReactNode
  /** Where today sits in the plan. Null when it is outside. */
  today: PlanPosition | null
  /** Daily closes, which is where the week's rating comes from. */
  history: RatingHistory
  /** The plan's rather than the week's: a task can be carried into another open week. */
  drag: TaskDragController
  save: DaySave
  onChange: (update: (current: PlanWeek) => PlanWeek) => void
  onRemove: () => void
  /** What the week's sprint is about changed. */
  onSprintFocus: (focus: PlanFocus) => void
}

/**
 * A week of a plan: a card of its own for the one you are in, and otherwise a row of the
 * list of weeks that opens to the same thing.
 */
export default function PlanWeekCard({ pinned = false, ...props }: WeekProps & { pinned?: boolean }) {
  const [open, setOpen] = useState(false)
  const { plan, index } = props
  const { done, total } = weekProgress(plan, index)
  const label = weekLabel(plan.weeks[index], index)
  const kind = weekTemplateOf(plan, index)
  const tag = kind && (
    <Tag dot={STUDY_TAG_SWATCH[(kind.color as StudyTagColor) ?? 'zinc'] ?? STUDY_TAG_SWATCH.zinc}>
      {kind.name.trim() || 'Unnamed'}
    </Tag>
  )

  const sprint = sprintOf(plan, index)

  if (pinned) {
    return (
      <Panel
        title={label}
        meta={weekRange(plan, index)}
        actions={
          <>
            {tag}
            <Progress done={done} total={total} />
          </>
        }
      >
        {sprint !== null && (
          <PlanFocusNote
            key={sprint}
            books={plan.references}
            of={`sprint ${sprint + 1}`}
            value={plan.sprintFocus?.[sprint]}
            onChange={props.onSprintFocus}
          />
        )}
        <WeekBody {...props} />
      </Panel>
    )
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="w-full flex items-center gap-3 px-4 nav:px-5 py-3 text-left hover:bg-raised transition-colors"
      >
        <Icon name={open ? 'down' : 'right'} size="w-4 h-4" />
        <span className="flex-1 min-w-0 flex items-center gap-x-3 gap-y-1 flex-wrap">
          <span className="font-medium text-ink">{label}</span>
          <span className="text-sm text-ink-3">{weekRange(plan, index)}</span>
          {tag}
          {!open && plan.weeks[index].focus?.text && (
            <span className="basis-full text-sm text-ink-2 truncate">{plan.weeks[index].focus.text}</span>
          )}
        </span>
        <Progress done={done} total={total} />
      </button>
      {open && (
        <div className="px-4 nav:px-5 pt-2 pb-5 flex flex-col gap-4">
          <WeekBody {...props} />
        </div>
      )}
    </div>
  )
}

/** The seven days as a strip, and the one that is open under it. */
function WeekBody({ plan, index, games, gameRow, today, history, drag, save, onChange, onRemove }: WeekProps) {
  const week = plan.weeks[index]
  const [editing, setEditing] = useState(false)

  // drawn through the template and written through it, so the first thing said about a day
  // writes that day with the template's tasks as they stand
  const days = week.days.map((day, at) => resolveDay(day, templateFor(plan, at, index)))
  const isToday = (at: number) => today?.week === index && today.day === at

  // decided on arrival: today, or the first day still asking for something
  const [picked, setPicked] = useState(() => {
    if (today?.week === index) return today.day
    return Math.max(0, days.findIndex(day => !isDaySettled(day)))
  })
  const at = Math.min(picked, days.length - 1)
  const template = templateFor(plan, at, index)

  return (
    <>
      <PlanFocusNote
        books={plan.references}
        of="this week"
        value={week.focus}
        onChange={focus => onChange(current => ({ ...current, focus }))}
      />

      {/* each day is also where a task is dropped to move it there */}
      <div
        role="group"
        aria-label={`Days of ${weekLabel(week, index)}`}
        className="grid grid-cols-7 gap-1.5 nav:gap-2"
      >
        {days.map((day, dayIndex) => {
          const { done, total } = dayProgress(day)
          const over = dayIndex !== at && drag.insertionAt(index, dayIndex) !== null
          return (
            <button
              key={dayIndex}
              type="button"
              {...dropTarget(index, dayIndex, day.tasks.length)}
              aria-pressed={dayIndex === at}
              onClick={() => setPicked(dayIndex)}
              className={`relative min-w-0 rounded-control border px-1 nav:px-3 py-2 text-center nav:text-left transition-colors ${
                over
                  ? 'border-you bg-fill-you'
                  : dayIndex === at
                    ? 'border-action bg-raised'
                    : 'border-line hover:border-line-strong'
              }`}
            >
              <span className={`block text-sm ${dayIndex === at || isToday(dayIndex) ? 'font-semibold text-ink' : 'text-ink-2'}`}>
                {formatDay(dayDate(plan, index, dayIndex)).split(' ')[0]}
              </span>
              <span className={`block text-xs ${total > 0 && done === total ? 'text-win' : 'text-ink-3'}`}>
                {total === 0 ? 'Free' : `${done}/${total}`}
              </span>
              {save.unsaved(index, dayIndex) && (
                <span className="absolute top-1.5 right-1.5">
                  <UnsavedDot />
                </span>
              )}
            </button>
          )
        })}
      </div>

      {days[at] && (
        <PlanDayCard
          key={at}
          week={index}
          index={at}
          day={days[at]}
          fromTemplate={inheritsTemplate(week.days[at], template)}
          date={dayDate(plan, index, at)}
          isToday={isToday(at)}
          isAhead={today !== null && (index > today.week || (index === today.week && at > today.day))}
          games={games}
          gameRow={gameRow}
          drag={drag}
          save={save}
          onChange={update =>
            onChange(current => ({
              ...current,
              days: current.days.map((entry, i) => (i === at ? update(resolveDay(entry, template)) : entry)),
            }))
          }
        />
      )}

      <div className="flex items-center gap-x-4 gap-y-2 flex-wrap border-t border-line pt-3">
        <WeekRatings plan={plan} index={index} today={today} history={history} />
        <Button kind="quiet" size="sm" icon="edit" className="ml-auto -mr-2.5" onClick={() => setEditing(true)}>
          Edit this week
        </Button>
      </div>

      <Modal open={editing} onClose={() => setEditing(false)} title={`Edit ${weekLabel(week, index)}`}>
        <div className="p-5 flex flex-col gap-4">
          <Field label="Name">
            <input
              value={week.name}
              onChange={event => onChange(current => ({ ...current, name: event.target.value }))}
              placeholder={`Week ${index + 1}`}
              className={INPUT}
            />
          </Field>
          {(plan.weekTemplates ?? []).length > 0 && (
            <Field label="Kind of week" hint="Which template its untouched days are filled from.">
              <select
                value={weekTemplateOf(plan, index)?.id ?? ''}
                onChange={event => {
                  const id = event.target.value
                  onChange(current => {
                    const next = { ...current }
                    if (id) next.template = id
                    else delete next.template
                    return next
                  })
                }}
                className={INPUT}
              >
                <option value="">Normal week</option>
                {(plan.weekTemplates ?? []).map(entry => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name.trim() || 'Unnamed'}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="flex items-center gap-2">
            <ConfirmDelete
              label="Remove week"
              ask={`Remove ${weekLabel(week, index)}?`}
              warning="Its tasks, notes and scores go with it, and every later week moves up seven days. Nothing is stored until you save the plan."
              onConfirm={() => {
                setEditing(false)
                onRemove()
              }}
            />
            <Button className="ml-auto" onClick={() => setEditing(false)}>
              Done
            </Button>
          </div>
        </div>
      </Modal>
    </>
  )
}
