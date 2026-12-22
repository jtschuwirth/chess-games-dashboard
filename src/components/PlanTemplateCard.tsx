'use client'

import { useState } from 'react'
import Button from '@/components/Button'
import ConfirmDelete from '@/components/ConfirmDelete'
import { Caption, Field } from '@/components/Label'
import Modal from '@/components/Modal'
import TemplateEditor from '@/components/TemplateEditor'
import { INPUT } from '@/components/ui'
import Segmented from '@/components/ui/Segmented'
import { MAX_SPRINT_WEEKS, dayDate, emptyTemplateDays } from '@/lib/plan'
import { formatDay } from '@/lib/days'
import { newIdeaId } from '@/lib/study'
import { STUDY_TAG_COLORS, STUDY_TAG_SWATCH } from '@/lib/study-tags'
import type { PlanWeekTemplate, StudyPlan } from '@/types/chess'

/**
 * The weeks every other week is shown through, saved by themselves so that keeping one does
 * not commit half-written days.
 */
export default function PlanTemplateCard({
  open,
  onClose,
  error,
  plan,
  unsaved,
  saving,
  justSaved,
  onSave,
  onChange,
}: {
  open: boolean
  onClose: () => void
  /** What went wrong saving it. */
  error: string | null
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
  /** Which kind of week the editor is on: null is the plan's own. */
  const [picked, setPicked] = useState<string | null>(null)

  const kinds = plan.weekTemplates ?? []
  const kind = kinds.find(entry => entry.id === picked) ?? null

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
    <Modal open={open} onClose={onClose} title="Template weeks" width="46rem">
      <div className="p-5 flex flex-col gap-4">
        <p>
          Every day shows its weekday&apos;s tasks from here until you change or tick something on it. From
          then on that day keeps its own.
        </p>

        <div className="flex items-end gap-2 flex-wrap">
          <Segmented
            label="Kind of week"
            value={kind?.id ?? ''}
            options={[
              { value: '', label: 'Normal week' },
              ...kinds.map(entry => ({ value: entry.id, label: entry.name.trim() || 'Unnamed' })),
            ]}
            onChange={setPicked}
          />
          <Button
            kind="quiet"
            size="sm"
            icon="plus"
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
          >
            Another kind of week
          </Button>
        </div>

        {kind && (
          <div className="flex items-end gap-x-5 gap-y-3 flex-wrap">
            <Field label="Name" className="w-52">
              <input
                value={kind.name}
                onChange={event => setKind(kind.id, { name: event.target.value })}
                placeholder="Review week"
                className={INPUT}
              />
            </Field>
            <div className="flex flex-col gap-2.5 pb-1.5">
              <Caption>Colour</Caption>
              <span className="flex items-center gap-1.5 flex-wrap">
                {STUDY_TAG_COLORS.map(option => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setKind(kind.id, { color: option })}
                    aria-label={`Colour ${option}`}
                    aria-pressed={(kind.color ?? 'zinc') === option}
                    className={`w-5 h-5 rounded-full ${STUDY_TAG_SWATCH[option]} ${
                      (kind.color ?? 'zinc') === option ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface' : ''
                    }`}
                  />
                ))}
              </span>
            </div>
            <ConfirmDelete
              label="Remove"
              ask="Remove this kind of week?"
              warning={
                usedBy(kind.id) > 0
                  ? `${usedBy(kind.id)} ${usedBy(kind.id) === 1 ? 'week goes' : 'weeks go'} back to the normal week.`
                  : 'No week follows it.'
              }
              className="ml-auto"
              onConfirm={() => {
                setPicked(null)
                // its weeks still name it, and read as the normal week once it is gone
                setKinds(current => current.filter(entry => entry.id !== kind.id))
              }}
            />
          </div>
        )}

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

        <Field
          label="Weeks in a sprint"
          hint="Groups the list of weeks. Leave it empty for no sprints."
          className="border-t border-line pt-4"
        >
          <input
            type="number"
            min={0}
            max={MAX_SPRINT_WEEKS}
            value={plan.sprintWeeks ?? ''}
            onChange={event => {
              const weeks = Math.round(Number(event.target.value))
              onChange(current => {
                const next = { ...current }
                if (weeks >= 2 && weeks <= MAX_SPRINT_WEEKS) next.sprintWeeks = weeks
                else delete next.sprintWeeks
                return next
              })
            }}
            className={`${INPUT} max-w-24`}
          />
        </Field>
      </div>

      <div className="sticky bottom-0 flex items-center justify-end gap-3 flex-wrap px-5 py-3.5 bg-surface border-t border-line">
        <span role="status" className={`mr-auto text-sm ${error ? 'text-loss' : 'text-ink-3'}`}>
          {error ?? (unsaved ? 'Only on this device until you save.' : justSaved ? 'Saved.' : '')}
        </span>
        <Button kind="default" onClick={onClose}>
          Close
        </Button>
        <Button onClick={onSave} busy={saving} disabled={!unsaved}>
          Save template
        </Button>
      </div>
    </Modal>
  )
}
