'use client'

import { useState } from 'react'
import CalcLines from '@/components/CalcLines'
import Chip from '@/components/Chip'
import { StepChecklist } from '@/components/MethodCard'
import Button from '@/components/Button'
import { Field } from '@/components/Label'
import Segmented from '@/components/ui/Segmented'
import {
  formatEvalGuess,
  parseEvalInput,
  stepAnswered,
  stepsFor,
  stepTitle,
  techniqueLead,
  techniqueSummary,
  VERDICT_WORD,
  VERDICTS,
  withCalculation,
  withVerdict,
} from '@/lib/daily'
import {
  COLOR_LABEL,
  type Color,
  type MoveLog,
  type MoveStep,
  type MoveStepId,
} from '@/types/chess'
import { INPUT, TEXTAREA } from '@/components/ui'


/**
 * The loop as a form: what you write before playing one move.
 *
 * It asks the same step documents the method page draws, so the questions cannot differ
 * between the screen that teaches the procedure and the screen that asks it of you — and
 * a step you add, reword or reorder arrives in both at once, with nothing deployed.
 *
 * **A gate is a control rather than a note**, and it is what makes filling this in the
 * same act as running the method: answering *yes, something concrete* takes the steps
 * marked `quiet` off the form, because there was nothing quiet to read. Answering *no*
 * puts them back. Book is the other branch, and it is nearly terminal — a prepared move
 * leaves only whatever you marked `always`, which should be the check that it survives
 * their reply.
 *
 * Where each question sits is yours too: the evaluation is a step like the rest, so
 * putting it at the end — after the position has been read rather than before — is a
 * matter of its `order` rather than of this file.
 */
export default function MoveLogForm({
  steps,
  log,
  color,
  inBook,
  onBook,
  onChange,
}: {
  /** The loop as it stands, in the order it is asked. */
  steps: MoveStep[]
  log: MoveLog
  /** Your side, so a chips step can say which lead is yours to press. */
  color: Color
  /** Whether your preparation still covers this move. */
  inBook: boolean
  /** Move the end of the book to this move, or past it. */
  onBook: (out: boolean) => void
  onChange: (update: (current: MoveLog) => MoveLog) => void
}) {
  const asked = stepsFor(steps, log.concrete, inBook)
  /**
   * The step on screen. Set on arrival rather than derived, or the first letter typed would
   * answer a step and move on to the next. Key this form by the move.
   */
  const [open, setOpen] = useState<MoveStepId | null>(
    () =>
      asked.find(step => !stepAnswered(log, step) && step.kind !== 'gate' && step.kind !== 'reminder')?.id ??
      asked[0]?.id ??
      null,
  )

  function setAnswer(id: MoveStepId, text: string) {
    onChange(current => {
      const answers = { ...current.answers }
      // deleted rather than set empty: an optional field assigned `undefined` rejects
      // the whole document, and an empty string is a question answered with nothing
      if (text.length === 0) delete answers[id]
      else answers[id] = text
      return { ...current, answers }
    })
  }

  /** The step's points, and what they add up to under them. */
  function renderPoints(step: MoveStep) {
    const verdicts = log.verdicts?.[step.id]
    const mine = techniqueLead(step, verdicts, color)
    const theirs = techniqueLead(step, verdicts, color === 'white' ? 'black' : 'white')

    return (
      <div className="flex flex-col gap-3">
        {(step.points ?? []).map(point => (
          <div key={point.id} className="flex items-center justify-between gap-x-4 gap-y-1.5 flex-wrap">
            <span className="text-sm text-ink">{point.label}</span>
            <span className="flex gap-1.5 flex-wrap">
              {VERDICTS.map(verdict => (
                <Chip
                  key={verdict}
                  active={verdicts?.[point.id] === verdict}
                  onClick={() => onChange(current => withVerdict(current, step.id, point.id, verdict))}
                >
                  {verdict === 'equal' ? 'Equal' : VERDICT_WORD[verdict]}
                </Chip>
              ))}
            </span>
          </div>
        ))}

        {/* derived: the highest point you lead on is what you play for */}
        {(mine || theirs) && (
          <p className="text-sm text-ink-2">
            {mine ? `Play for ${mine.point.label.toLowerCase()}.` : 'No lead of yours yet.'}
            {theirs &&
              ` Keep ${COLOR_LABEL[theirs.side]}’s ${theirs.point.label.toLowerCase()} from growing.`}
          </p>
        )}
      </div>
    )
  }

  /** What a step that is not open says under its name. */
  function summary(step: MoveStep): string {
    if (step.kind === 'gate') return log.concrete ? 'Yes, something concrete' : 'No, it is quiet'
    return [
      step.kind === 'chips' && techniqueSummary(step, log.verdicts?.[step.id]),
      step.kind === 'eval' && !inBook && log.evaluation !== null && formatEvalGuess(log.evaluation),
      step.kind === 'calc' &&
        (log.calculations?.[step.id] ?? [])
          .map(line => line.text)
          .filter(Boolean)
          .join('; '),
      log.answers[step.id],
    ]
      .filter(Boolean)
      .join('. ')
  }

  function body(step: MoveStep) {
    return (
      <>
        {step.kind === 'chips' && renderPoints(step)}
        {/* not in book: there you are recalling a move, not judging a position */}
        {step.kind === 'eval' && !inBook && (
          <Field label="What is it worth?" hint="From White’s side, in pawns.">
            <input
              defaultValue={formatEvalGuess(log.evaluation)}
              onBlur={event =>
                onChange(current => ({ ...current, evaluation: parseEvalInput(event.target.value) }))
              }
              placeholder="+0.40"
              className={`${INPUT} w-28`}
            />
          </Field>
        )}
        {step.kind === 'gate' && (
          <Segmented
            label={stepTitle(step)}
            options={[
              { value: true, label: 'Yes' },
              { value: false, label: 'No, it is quiet' },
            ]}
            value={log.concrete}
            onChange={concrete => onChange(current => ({ ...current, concrete }))}
          />
        )}
        {(step.kind === 'calc' || step.kind === 'reminder') && step.prompt && (
          <p className="text-sm text-ink-2">{step.prompt}</p>
        )}
        {step.kind === 'calc' && (
          <CalcLines
            lines={log.calculations?.[step.id] ?? []}
            onChange={lines => onChange(current => withCalculation(current, step.id, lines))}
          />
        )}
        {/* a calculation is its lines and a reminder asks for nothing, unless something was
            written there before the step's kind was changed */}
        {((step.kind !== 'calc' && step.kind !== 'reminder') || (log.answers[step.id] ?? '').length > 0) && (
          <textarea
            aria-label={stepTitle(step)}
            value={log.answers[step.id] ?? ''}
            onChange={event => setAnswer(step.id, event.target.value)}
            rows={3}
            placeholder={step.prompt}
            className={TEXTAREA}
          />
        )}
        {step.kind !== 'chips' && <StepChecklist lines={step.checklist ?? []} />}
      </>
    )
  }

  // a step the gate took off the form leaves the first one open
  const at = Math.max(0, asked.findIndex(step => step.id === open))

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-x-4 gap-y-2 flex-wrap">
        {inBook ? (
          <span className="flex items-center gap-3 flex-wrap text-sm text-ink-2">
            Still in your preparation?
            <Segmented
              label="Still in your preparation?"
              options={[
                { value: true, label: 'Yes' },
                { value: false, label: 'No, it ends here' },
              ]}
              value
              onChange={still => onBook(!still)}
            />
          </span>
        ) : (
          <>
            <span className="flex items-center gap-1 flex-wrap text-sm text-ink-2">
              Past your preparation.
              {/* a mispress has to be undoable from the move it was made on */}
              <Button kind="quiet" size="sm" onClick={() => onBook(false)}>
                This move was still prepared
              </Button>
            </span>
            <label className="flex items-center gap-2 text-sm text-ink-2">
              Minutes spent
              <input
                defaultValue={log.minutes === undefined ? '' : String(log.minutes)}
                onBlur={event => {
                  const text = event.target.value.trim()
                  const value = Number(text)
                  onChange(current => {
                    const next = { ...current }
                    if (text.length === 0 || !Number.isFinite(value)) delete next.minutes
                    else next.minutes = Math.max(0, Math.round(value))
                    return next
                  })
                }}
                inputMode="numeric"
                className={`${INPUT} w-16`}
              />
            </label>
          </>
        )}
      </div>

      {asked.length === 0 && <p className="text-sm text-ink-3">Nothing is asked of this move.</p>}

      <ol className="flex flex-col gap-4">
        {asked.map((step, index) => {
          const current = index === at
          const answer = summary(step)
          const done = stepAnswered(log, step)
          return (
            <li key={step.id} className="flex gap-3">
              <span
                aria-hidden="true"
                className={`w-7 h-7 shrink-0 rounded-full border flex items-center justify-center text-sm font-medium ${
                  current
                    ? 'bg-action border-action text-action-ink'
                    : done
                      ? 'bg-fill-win-soft border-transparent text-win'
                      : 'border-line-strong text-ink-3'
                }`}
              >
                {index + 1}
              </span>
              <div className="flex-1 min-w-0 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(step.id)}
                  aria-expanded={current}
                  className="self-stretch text-left pt-0.5"
                >
                  <span className={`text-base ${current ? 'font-semibold text-ink' : 'text-ink-2 hover:text-ink'}`}>
                    {stepTitle(step)}
                  </span>
                  {!current && answer && <span className="block text-sm text-ink-3 line-clamp-2">{answer}</span>}
                </button>
                {current && (
                  <>
                    {body(step)}
                    {index + 1 < asked.length && (
                      <Button className="self-start" onClick={() => setOpen(asked[index + 1].id)}>
                        Next step
                      </Button>
                    )}
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
