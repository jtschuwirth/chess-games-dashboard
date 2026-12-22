'use client'

import { useState } from 'react'
import FormDialog from '@/components/FormDialog'
import { Field, Label } from '@/components/Label'
import TemplateEditor from '@/components/TemplateEditor'
import { formatDay } from '@/lib/days'
import { buildPlan, dateAt, parseTaskLine, startOfDay } from '@/lib/plan'
import type { PlanTask, PlanTemplateDay } from '@/types/chess'
import { INPUT } from '@/components/ui'
import Segmented from '@/components/ui/Segmented'


const LENGTHS = [1, 2, 4, 8, 12]

/** `YYYY-MM-DD` for a date input, in local time rather than UTC. */
function dateValue(ms: number): string {
  const date = new Date(ms)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** The same four tasks every day, which is what a plan looked like before templates. */
function startingWeek(): PlanTemplateDay[] {
  const tasks = ['daily game', 'solve puzzles ×5', 'play rapid 15+10 games ×2', 'analyse the games']
    .map(parseTaskLine)
    .filter((task): task is PlanTask => task !== null)

  return Array.from({ length: 7 }, () => ({ tasks: tasks.map(task => ({ ...task })) }))
}

/**
 * Starting a plan: a name, a start date, how long, and **the template week**.
 *
 * It used to be one list of tasks copied onto every day of every week, which is what
 * the template replaced — and a plan built that way arrived with all eighty-four days
 * already written, so nothing inherited and the template had nothing left to do.
 * Setting the template up here instead means a new plan starts in the state a plan
 * should start in: the week says what to do, and not one day has been said anything
 * about.
 *
 * It is the same editor the plan's own card uses, so a week can be typed out or pasted
 * in as JSON before the plan exists — which is the other half of why it belongs here.
 */
export default function PlanForm({
  busy,
  onCreate,
  onClose,
  error: failed,
}: {
  busy: boolean
  onCreate: (plan: ReturnType<typeof buildPlan>) => void
  onClose: () => void
  /** What went wrong saving it. */
  error?: string | null
}) {
  const [name, setName] = useState('')
  const [start, setStart] = useState(() => dateValue(Date.now()))
  const [weeks, setWeeks] = useState(4)
  const [template, setTemplate] = useState<PlanTemplateDay[] | undefined>(startingWeek)
  const [error, setError] = useState<string | null>(null)

  function submit() {
    const trimmed = name.trim()
    if (trimmed.length === 0) {
      setError('Give the plan a name.')
      return
    }

    // the date input hands back YYYY-MM-DD, which Date reads as UTC midnight
    const [year, month, day] = start.split('-').map(Number)
    if (!year || !month || !day) {
      setError('Pick a start date.')
      return
    }

    setError(null)
    onCreate(
      buildPlan({
        name: trimmed,
        startDate: startOfDay(new Date(year, month - 1, day).getTime()),
        weeks,
        template,
      }),
    )
  }

  /**
   * What to call each position in the week, read off the date as it is picked.
   *
   * The whole point of the template being by position is that position 0 is always the
   * same weekday — so the labels follow the start date rather than being fixed, or a
   * plan starting on a Wednesday would be set up against somebody else's Monday.
   */
  function labelFor(index: number): string {
    const [year, month, day] = start.split('-').map(Number)
    if (!year || !month || !day) return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th'][index]

    const first = startOfDay(new Date(year, month - 1, day).getTime())
    return formatDay(dateAt({ startDate: first }, index)).split(' ')[0]
  }

  return (
    <FormDialog
      open
      onClose={onClose}
      title="New plan"
      submit="Create plan"
      busy={busy}
      error={error ?? failed}
      width="44rem"
      onSubmit={submit}
    >
      <div className="grid sm:grid-cols-[minmax(0,1fr)_11rem] gap-4">
        <Field label="Name">
          <input
            data-autofocus
            value={name}
            onChange={event => setName(event.target.value)}
            placeholder="Yusupov intermediate"
            className={INPUT}
          />
        </Field>
        <Field label="Starts">
          <input
            type="date"
            value={start}
            onChange={event => setStart(event.target.value)}
            className={`${INPUT} [color-scheme:dark]`}
          />
        </Field>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label>Length</Label>
        <Segmented
          label="Length"
          value={weeks}
          onChange={setWeeks}
          options={LENGTHS.map(value => ({ value, label: `${value} week${value === 1 ? '' : 's'}` }))}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label hint="What each day asks for, on every week. A day can still be changed on its own.">Normal week</Label>
        <TemplateEditor template={template} labelFor={labelFor} onChange={setTemplate} />
      </div>
    </FormDialog>
  )
}
