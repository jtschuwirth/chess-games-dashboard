'use client'

import { useState } from 'react'
import PlanDayCard, { type DaySave } from '@/components/PlanDayCard'
import { WeekRatings } from '@/components/PlanRatings'
import { dayDate, inheritsTemplate, resolveDay, templateFor, weekLabel, weekProgress, weekRange, weekTemplateOf, type PlanPosition } from '@/lib/plan'
import { STUDY_TAG_PILL, STUDY_TAG_SWATCH, type StudyTagColor } from '@/lib/study-tags'
import type { RatingHistory } from '@/lib/rating-history'
import type { TaskDragController } from '@/lib/use-task-drag'
import type { GameRecord, PlanWeek, StudyPlan } from '@/types/chess'

/**
 * A week of a plan, folded away unless it is the one you are in.
 *
 * A plan runs for months, so showing every day of every week at once is a page you have
 * to scroll past rather than read. Which week opens is decided once on arrival, in a
 * lazy initialiser: deriving it on every render would fold a week shut the moment you
 * finished it, the way the review form's tag picker once closed on the first tag.
 */
export default function PlanWeekCard({
  plan,
  index,
  games,
  gameRow,
  today,
  history,
  startOpen,
  drag,
  save,
  onChange,
  onRemove,
}: {
  plan: StudyPlan
  index: number
  games: GameRecord[]
  gameRow: (game: GameRecord) => React.ReactNode
  /** Where today sits in the plan, so the right day is badged. Null when it is outside. */
  today: PlanPosition | null
  /** Daily closes, which is where the week's rating comes from. */
  history: RatingHistory
  /** Whether this is the week to open on arrival — today's, or the first unfinished one. */
  startOpen: boolean
  /**
   * Carrying a task about, which is the plan's rather than the week's: a task dragged out
   * of Sunday can land on the Monday of the week below. Only into an *open* week, since a
   * folded one draws no days to drop onto — which is the honest limit of a gesture that
   * has to point at something.
   */
  drag: TaskDragController
  /** Saving one day on its own; the week only passes it through. */
  save: DaySave
  onChange: (update: (current: PlanWeek) => PlanWeek) => void
  onRemove: () => void
}) {
  const [open, setOpen] = useState(startOpen)

  const week = plan.weeks[index]
  const { done, total } = weekProgress(week)
  const label = weekLabel(week, index)
  const kind = weekTemplateOf(plan, index)
  const color = (kind?.color && kind.color in STUDY_TAG_SWATCH ? kind.color : 'zinc') as StudyTagColor
  const kinds = plan.weekTemplates ?? []

  return (
    <section className="relative border border-zinc-800 rounded-xl bg-zinc-950/40 overflow-hidden">
      {/* the kind of week, at the edge where a column of weeks is scanned */}
      {kind && <span aria-hidden className={`absolute left-0 inset-y-0 w-1 ${STUDY_TAG_SWATCH[color]}`} />}
      <div className="flex items-center gap-3 px-4 py-3 flex-wrap">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={open ? `Fold ${label} away` : `Open ${label}`}
          title={open ? `Fold ${label} away` : `Open ${label}`}
          className="w-5 h-5 shrink-0 flex items-center justify-center rounded border border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-100 transition-colors leading-none"
        >
          {open ? '−' : '+'}
        </button>

        <input
          value={week.name}
          onChange={event => onChange(current => ({ ...current, name: event.target.value }))}
          placeholder={`week ${index + 1}`}
          aria-label={`Name for ${label}`}
          className="bg-transparent outline-none text-sm font-semibold text-zinc-100 placeholder:text-zinc-100/90 min-w-0 w-36 focus:text-white"
        />

        <span className="text-xs text-zinc-500 shrink-0">{weekRange(plan, index)}</span>

        {kinds.length > 0 && (
          <select
            value={kind?.id ?? ''}
            onChange={event => {
              const id = event.target.value
              onChange(current => {
                const next = { ...current }
                if (id) next.template = id
                else delete next.template
                return next
              })
            }}
            aria-label={`Which template ${label} follows`}
            title="Which template this week's days are shown through"
            className={`text-xs rounded-md border px-1.5 h-6 outline-none shrink-0 ${
              kind ? STUDY_TAG_PILL[color] : 'border-zinc-800 bg-zinc-950 text-zinc-500'
            }`}
          >
            <option value="">Normal week</option>
            {kinds.map(entry => (
              <option key={entry.id} value={entry.id}>
                {entry.name.trim() || 'unnamed'}
              </option>
            ))}
          </select>
        )}

        <span className="ml-auto flex items-center gap-3 shrink-0">
          <span className="w-20 h-1.5 bg-zinc-800 rounded-full overflow-hidden hidden sm:block">
            <span
              className="block h-full bg-emerald-500/70 rounded-full"
              style={{ width: total === 0 ? '0%' : `${(done / total) * 100}%` }}
            />
          </span>
          <span className="text-xs font-mono text-zinc-600 tabular-nums">
            {done}/{total}
          </span>
          <button
            type="button"
            onClick={onRemove}
            title={`Remove ${label}`}
            aria-label={`Remove ${label}`}
            className="text-xs text-zinc-700 hover:text-red-400 transition-colors"
          >
            ✕
          </button>
        </span>
      </div>

      {open && (
        <div className="px-3 pb-3 flex flex-col gap-3">
          <WeekRatings plan={plan} index={index} today={today} history={history} />

          {week.days.map((day, dayIndex) => {
            /*
              Drawn through the template, and written through it too. The card is handed
              a day that already carries the template's tasks, and whatever it hands back
              is applied to that same resolved day — so the first thing said about a
              Monday writes the Monday, and nothing else needed a materialise step.
            */
            const template = templateFor(plan, dayIndex, index)
            const inherited = inheritsTemplate(day, template)

            return (
              <PlanDayCard
                key={dayIndex}
                week={index}
                index={dayIndex}
                day={resolveDay(day, template)}
                fromTemplate={inherited}
                date={dayDate(plan, index, dayIndex)}
                isToday={today?.week === index && today.day === dayIndex}
                games={games}
                gameRow={gameRow}
                drag={drag}
                save={save}
                onChange={update =>
                  onChange(current => ({
                    ...current,
                    days: current.days.map((entry, i) =>
                      i === dayIndex ? update(resolveDay(entry, template)) : entry,
                    ),
                  }))
                }
              />
            )
          })}
        </div>
      )}
    </section>
  )
}
