'use client'

import { useState } from 'react'
import {
  DAYS_PER_WEEK,
  templateFromJson,
  templateToJson,
} from '@/lib/plan'
import Button from '@/components/Button'
import { Field } from '@/components/Label'
import { INPUT, TEXTAREA } from '@/components/ui'
import type { PlanTask, PlanTemplateDay } from '@/types/chess'

/**
 * The week every other week is shown through, as a thing you edit.
 *
 * Shared by the form that creates a plan and the card on the plan itself, because they
 * are the same job at two moments: setting one up before there is anything to tick, and
 * changing it once the weeks are running. Two copies would be two places for the `×5`
 * rule and the JSON shape to drift, which is the reason every other vocabulary here is
 * written once.
 *
 * The rows are deliberately thinner than a day's. A template says *what to do*, so it
 * has a text box, how many there are and a way to remove one; it has no tick, no
 * stepper, no note and no grip, because none of those are things a template can answer.
 */
export default function TemplateEditor({
  template,
  labelFor,
  onChange,
}: {
  template: PlanTemplateDay[] | undefined
  /** What to call each position — the weekday, read off whatever start date is in force. */
  labelFor: (index: number) => string
  /**
   * The whole week back, or `undefined` once nothing is left in it.
   *
   * Absent rather than seven empty entries, so a plan with nothing in its template has
   * no field — which is what lets its days stop inheriting the moment the last task
   * goes, and what keeps the writer from storing an empty one.
   */
  onChange: (next: PlanTemplateDay[] | undefined) => void
}) {
  /** The JSON box, seeded when it is opened rather than bound to the template. */
  const [json, setJson] = useState<string | null>(null)
  const [jsonError, setJsonError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const days = Array.from(
    { length: DAYS_PER_WEEK },
    (unused, index) => template?.[index]?.tasks ?? [],
  )

  function setDay(index: number, update: (current: PlanTask[]) => PlanTask[]) {
    // one object per day, never a list of lists: Firestore rejects the whole document
    // over an array directly inside an array, which is how this shipped broken once
    const next = days.map((tasks, at) => ({ tasks: at === index ? update(tasks) : tasks }))
    onChange(next.some(day => day.tasks.length > 0) ? next : undefined)
  }

  /** Replace the week with what is in the box, or say why that cannot be done. */
  function importJson() {
    const read = templateFromJson(json ?? '')
    if (typeof read === 'string') {
      setJsonError(read)
      return
    }

    onChange(read.template ?? undefined)
    setJsonError(null)
    setJson(null)
  }

  return (
    <div className="flex flex-col gap-2">
      {days.map((tasks, index) => (
        <TemplateDay
          key={index}
          label={labelFor(index)}
          tasks={tasks}
          onChange={update => setDay(index, update)}
        />
      ))}

      {/* a week as text, which is how one gets from a notebook into the app: seeded when opened, never bound */}
      <Button
        kind="quiet"
        size="sm"
        icon={json === null ? 'right' : 'down'}
        aria-expanded={json !== null}
        className="self-start -ml-2.5"
        onClick={() => {
          setJson(json === null ? templateToJson(template) : null)
          setJsonError(null)
          setCopied(false)
        }}
      >
        Copy or paste the week as JSON
      </Button>

      {json !== null && (
        <Field label="Week as JSON" error={jsonError} hint="Replacing puts the whole week in.">
          <textarea
            value={json}
            onChange={event => {
              setJson(event.target.value)
              setJsonError(null)
            }}
            rows={8}
            spellCheck={false}
            className={TEXTAREA}
          />
        </Field>
      )}
      {json !== null && (
        <div className="flex items-center gap-2">
          <Button
            kind="default"
            size="sm"
           
            onClick={() => {
              navigator.clipboard?.writeText(json).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </Button>
          <Button kind="default" size="sm" onClick={importJson}>
            Replace the week
          </Button>
        </div>
      )}
    </div>
  )
}

/** One weekday of the template: its name, and what it asks for. */
function TemplateDay({
  label,
  tasks,
  onChange,
}: {
  label: string
  tasks: PlanTask[]
  onChange: (update: (current: PlanTask[]) => PlanTask[]) => void
}) {
  function patch(at: number, update: (current: PlanTask) => PlanTask) {
    onChange(current => current.map((task, i) => (i === at ? update(task) : task)))
  }

  return (
    <div className="grid sm:grid-cols-[3.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 items-start border-t border-line first:border-t-0 pt-2">
      <span className="sm:pt-1.5 text-sm font-medium text-ink">{label}</span>
      <div className="min-w-0 flex flex-col gap-1.5">
        {tasks.map((task, at) => (
          <div key={at} className="flex items-center gap-2">
            <input
              value={task.text}
              onChange={event => {
                const text = event.target.value
                patch(at, current => ({ ...current, text }))
              }}
              placeholder="Something to do"
              aria-label={`${label} task ${at + 1}`}
              className={`${INPUT} flex-1 min-w-0`}
            />
            <input
              type="number"
              min={1}
              max={999}
              value={task.target}
              title="How many of these in a day"
              onChange={event => {
                const target = Math.max(1, Math.min(999, Math.round(Number(event.target.value) || 1)))
                patch(at, current => ({ ...current, target }))
              }}
              aria-label={`How many of ${task.text.trim() || 'this task'} in a day`}
              className={`${INPUT} w-16 text-right`}
            />
            <Button
              kind="quiet"
              icon="trash"
              onClick={() => onChange(current => current.filter((_, i) => i !== at))}
              title="Remove this task"
              aria-label="Remove this task"
            />
          </div>
        ))}
        <Button
          kind="quiet"
          size="sm"
          icon="plus"
          className="self-start -ml-2.5"
          onClick={() => onChange(current => [...current, { text: '', target: 1, done: 0 }])}
          aria-label={`Add a task to ${label}`}
        >
          Add a task
        </Button>
      </div>
    </div>
  )
}
