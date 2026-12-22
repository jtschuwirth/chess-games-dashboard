'use client'

import { useState } from 'react'
import Button from '@/components/Button'
import { Field } from '@/components/Label'
import Panel from '@/components/Section'
import { INPUT, LINK, TEXTAREA } from '@/components/ui'
import type { PlanReference, StudyPlan } from '@/types/chess'

/**
 * What the plan is for and what it works from. Saved with the plan, like its weeks. The
 * goals are one box, a line each; `planBody` drops the empty lines.
 */
export default function PlanBrief({
  plan,
  onChange,
}: {
  plan: StudyPlan
  onChange: (update: (current: StudyPlan) => StudyPlan) => void
}) {
  const [editing, setEditing] = useState(false)
  const references = plan.references ?? []
  const goals = (plan.goals ?? []).filter(goal => goal.trim())

  function setReference(index: number, patch: Partial<PlanReference>) {
    onChange(current => ({
      ...current,
      references: (current.references ?? []).map((ref, i) => (i === index ? { ...ref, ...patch } : ref)),
    }))
  }

  return (
    <Panel
      title="Goals and books"
      actions={
        <Button kind="quiet" size="sm" icon={editing ? 'check' : 'edit'} onClick={() => setEditing(!editing)}>
          {editing ? 'Done' : 'Edit'}
        </Button>
      }
    >
      {editing ? (
        <>
          <Field label="Goals" hint="One a line.">
            <textarea
              value={(plan.goals ?? []).join('\n')}
              onChange={event => {
                const goals = event.target.value.split('\n')
                onChange(current => ({ ...current, goals }))
              }}
              rows={Math.max(3, (plan.goals ?? []).length + 1)}
              placeholder="Drill king and pawn endings until they are automatic"
              className={TEXTAREA}
            />
          </Field>
          <div className="flex flex-col gap-4">
            {references.map((ref, index) => (
              <fieldset key={index} className="flex flex-col gap-2 border-t border-line pt-3">
                <div className="flex items-end gap-2">
                  <Field label="Book or reference" className="flex-1">
                    <input
                      value={ref.title}
                      onChange={event => setReference(index, { title: event.target.value })}
                      placeholder="Silman's Complete Endgame Course"
                      className={INPUT}
                    />
                  </Field>
                  <Button
                    kind="quiet"
                    icon="trash"
                    title="Remove this reference"
                    aria-label="Remove this reference"
                    onClick={() =>
                      onChange(current => ({
                        ...current,
                        references: (current.references ?? []).filter((_, i) => i !== index),
                      }))
                    }
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  <Field label="What it is for">
                    <input
                      value={ref.note ?? ''}
                      onChange={event => setReference(index, { note: event.target.value })}
                      placeholder="Rook endings"
                      className={INPUT}
                    />
                  </Field>
                  <Field label="Link">
                    <input
                      value={ref.url ?? ''}
                      onChange={event => setReference(index, { url: event.target.value })}
                      placeholder="https://"
                      className={INPUT}
                    />
                  </Field>
                </div>
              </fieldset>
            ))}
            <Button
              kind="default"
              size="sm"
              icon="plus"
              className="self-start"
              onClick={() =>
                onChange(current => ({ ...current, references: [...(current.references ?? []), { title: '' }] }))
              }
            >
              Add a book or reference
            </Button>
          </div>
        </>
      ) : goals.length === 0 && references.length === 0 ? (
        <p className="text-sm text-ink-3">Say what this plan is for and the books it works from.</p>
      ) : (
        <>
          {goals.length > 0 && (
            <ul className="list-disc pl-5 flex flex-col gap-1.5">
              {goals.map((goal, index) => (
                <li key={index}>{goal}</li>
              ))}
            </ul>
          )}
          {references.length > 0 && (
            <ul className="divide-y divide-line border-t border-line">
              {references.map((ref, index) => (
                <li key={index} className="py-2.5">
                  {ref.url?.trim() ? (
                    <a href={ref.url} target="_blank" rel="noreferrer" className={LINK}>
                      {ref.title || ref.url}
                    </a>
                  ) : (
                    <span className="text-ink">{ref.title}</span>
                  )}
                  {ref.note && <span className="block text-sm text-ink-3">{ref.note}</span>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Panel>
  )
}
