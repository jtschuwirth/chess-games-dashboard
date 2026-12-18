'use client'

import { useState } from 'react'
import ConfirmDelete from '@/components/ConfirmDelete'
import TemplateEditor from '@/components/TemplateEditor'
import { INPUT_SM } from '@/components/ui'
import { MAX_SPRINT_WEEKS, dayDate, emptyTemplateDays } from '@/lib/plan'
import { formatDay } from '@/lib/days'
import { newIdeaId } from '@/lib/study'
import { STUDY_TAG_COLORS, STUDY_TAG_SWATCH, type StudyTagColor } from '@/lib/study-tags'
import type { PlanTemplateDay, PlanWeekTemplate, StudyPlan } from '@/types/chess'
import { SaveOne, UnsavedDot } from '@/components/Unsaved'

/**
 * The week every other week is shown through.
 *
 * A plan is the same handful of tasks on most days, and typing them into eighty-four
 * days is why a plan does not get written down. So one week says what each weekday asks
 * for; every day of every week draws its tasks from the entry at its own position, and
 * none of it reaches a day's document until that day is touched.
 *
 * It is **above** the weeks because it is what they are made of: the thing you set up
 * once, before there is anything to tick. Folded by default for the same reason — it is
 * read when a plan is being written and almost never afterwards.
 *
 * The rows are deliberately thinner than a day's. A template says what to do, so it has
 * a text box, how many there are and a way to remove one; it has no tick, no stepper, no
 * note and no grip, because none of those are things a template can answer. Drawing a
 * day's row here would offer four controls that do nothing.
 */
export default function PlanTemplateCard({
  plan,
  unsaved,
  saving,
  justSaved,
  onSave,
  onChange,
}: {
  plan: StudyPlan
  /** Whether the template differs from the copy Firestore has. */
  unsaved: boolean
  saving: boolean
  justSaved: boolean
  /** Writing the template by itself, the way a day of the plan is written by itself. */
  onSave: () => void
  /** An updater, like every edit on this page, for the reason the day card states. */
  onChange: (update: (current: StudyPlan) => StudyPlan) => void
}) {
  const [open, setOpen] = useState(false)
  /** Which kind of week the editor is on: null is the plan's own. */
  const [picked, setPicked] = useState<string | null>(null)

  const kinds = plan.weekTemplates ?? []
  const kind = kinds.find(entry => entry.id === picked) ?? null
  const count = (days: PlanTemplateDay[] | undefined) =>
    (days ?? []).reduce((total, day) => total + day.tasks.length, 0)
  const total = count(plan.template)

  const setKinds = (update: (current: PlanWeekTemplate[]) => PlanWeekTemplate[]) =>
    onChange(current => {
      const next = { ...current }
      const kinds = update(current.weekTemplates ?? [])
      if (kinds.length > 0) next.weekTemplates = kinds
      else delete next.weekTemplates
      return next
    })
  const setKind = (id: string, patch: Partial<PlanWeekTemplate>) =>
    setKinds(current => current.map(entry => (entry.id === id ? { ...entry, ...patch } : entry)))
  const usedBy = (id: string) => plan.weeks.filter(week => week.template === id).length



  return (
    <section
      className={`bg-zinc-900 border rounded-xl transition-colors ${
        unsaved ? 'border-amber-500/40' : 'border-zinc-800'
      }`}
    >
      <div className="flex items-center gap-3 px-3 py-2.5">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="flex items-baseline gap-3 flex-1 min-w-0 text-left"
        >
          <h2 className="text-sm font-semibold text-zinc-100 shrink-0">Template weeks</h2>
          <span className="text-xs text-zinc-500 truncate">
            {total === 0 && kinds.length === 0
              ? 'what every week asks for, before you tick anything'
              : [
                  `${total} task${total === 1 ? '' : 's'} a normal week`,
                  ...kinds.map(entry => entry.name.trim() || 'unnamed'),
                  ...(plan.sprintWeeks ? [`sprints of ${plan.sprintWeeks} weeks`] : []),
                ].join(' · ')}
          </span>
        </button>

        {/*
          A dot rather than a word, the sheet's rule — and it shows while the card is
          folded, because that is when you need telling there is something here to save.
        */}
        {unsaved && (
          <UnsavedDot title="Only on this device" />
        )}

        {/*
          Saves the template and nothing else, the way a day of the plan does. Setting
          one up is what you do before there is anything to tick, so being made to commit
          a half-written week of days to keep it is the wrong unit.
        */}
        {(unsaved || saving) && <SaveOne onSave={onSave} saving={saving} />}
        {justSaved && !unsaved && <span className="text-xs text-emerald-400 shrink-0">Saved</span>}

        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-label={open ? 'Fold the template' : 'Open the template'}
          className="w-6 h-6 shrink-0 rounded-md border border-zinc-800 text-zinc-500 hover:text-zinc-200 hover:border-zinc-600 transition-colors text-sm leading-none"
        >
          {open ? '−' : '+'}
        </button>
      </div>

      {open && (
        <div className="px-3 pb-3 flex flex-col gap-2">
          {/*
            The one thing the rows cannot say: where these tasks turn up, and what makes
            one stop being a template task and start being a day's own.
          */}
          <p className="text-xs text-zinc-600">
            Every day of a week shows the row at its own position of that week&apos;s
            template. Tick, change or mark one on a day and that day is written with these
            tasks as they stand.
          </p>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-zinc-500">Sprints of</span>
            <input
              type="number"
              min={0}
              max={MAX_SPRINT_WEEKS}
              value={plan.sprintWeeks ?? ''}
              placeholder="—"
              onChange={event => {
                const weeks = Math.round(Number(event.target.value))
                onChange(current => {
                  const next = { ...current }
                  if (weeks >= 2 && weeks <= MAX_SPRINT_WEEKS) next.sprintWeeks = weeks
                  else delete next.sprintWeeks
                  return next
                })
              }}
              aria-label="Weeks per sprint"
              className={`${INPUT_SM} w-16`}
            />
            <span className="text-xs text-zinc-500">weeks</span>
          </div>

          {/* one tab per kind of week; the plan's own is the one every week follows unless told otherwise */}
          <div className="flex items-center gap-1.5 flex-wrap" role="tablist">
            {[{ id: null, name: 'Normal week', color: undefined }, ...kinds].map(entry => (
              <button
                key={entry.id ?? 'normal'}
                type="button"
                role="tab"
                aria-selected={(kind?.id ?? null) === entry.id}
                onClick={() => setPicked(entry.id)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 h-8 text-xs transition-colors ${
                  (kind?.id ?? null) === entry.id
                    ? 'border-zinc-500 bg-zinc-800 text-zinc-100'
                    : 'border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {entry.id && (
                  <span className={`w-2 h-2 rounded-full ${STUDY_TAG_SWATCH[(entry.color as StudyTagColor) ?? 'zinc'] ?? STUDY_TAG_SWATCH.zinc}`} />
                )}
                {entry.name.trim() || 'unnamed'}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                const id = newIdeaId()
                const used = new Set(kinds.map(entry => entry.color))
                const color = STUDY_TAG_COLORS.find(option => option !== 'zinc' && !used.has(option)) ?? 'sky'
                setKinds(current => [
                  ...current,
                  { id, name: current.length === 0 ? 'Review week' : '', color, days: emptyTemplateDays() },
                ])
                setPicked(id)
              }}
              className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors px-1"
            >
              + Another kind of week
            </button>
          </div>

          {kind && (
            <div className="flex items-center gap-2 flex-wrap">
              <input
                value={kind.name}
                onChange={event => setKind(kind.id, { name: event.target.value })}
                placeholder="Review week"
                aria-label="Name of this kind of week"
                className={`${INPUT_SM} w-44`}
              />
              <span className="flex items-center gap-1">
                {STUDY_TAG_COLORS.map(option => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setKind(kind.id, { color: option })}
                    aria-label={`Colour ${option}`}
                    aria-pressed={(kind.color ?? 'zinc') === option}
                    className={`w-4 h-4 rounded-full ${STUDY_TAG_SWATCH[option]} ${
                      (kind.color ?? 'zinc') === option ? 'ring-2 ring-zinc-100 ring-offset-1 ring-offset-zinc-900' : 'opacity-60 hover:opacity-100'
                    }`}
                  />
                ))}
              </span>
              <span className="ml-auto text-xs text-zinc-600">
                {usedBy(kind.id)} week{usedBy(kind.id) === 1 ? '' : 's'} · {count(kind.days)} tasks
              </span>
              <ConfirmDelete
                label="Remove"
                ask="Remove this kind?"
                warning={usedBy(kind.id) > 0 ? `its weeks go back to the normal week` : undefined}
                onConfirm={() => {
                  setPicked(null)
                  // its weeks still name it, and read as the normal week once it is gone
                  setKinds(current => current.filter(entry => entry.id !== kind.id))
                }}
              />
            </div>
          )}

          {/* the same editor the form that creates a plan uses — one of it, so the `×5`
              rule and the JSON shape cannot drift between the two moments it is used */}
          <TemplateEditor
            key={kind?.id ?? 'normal'}
            template={kind ? kind.days : plan.template}
            labelFor={index => formatDay(dayDate(plan, 0, index)).split(' ')[0]}
            onChange={next =>
              kind
                ? setKind(kind.id, { days: next ?? emptyTemplateDays() })
                : onChange(current => {
                    const plan = { ...current }
                    if (next) plan.template = next
                    else delete plan.template
                    return plan
                  })
            }
          />
        </div>
      )}
    </section>
  )
}
