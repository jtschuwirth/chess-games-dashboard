'use client'

import CalcLines from '@/components/CalcLines'
import Chip from '@/components/Chip'
import { StepChecklist } from '@/components/MethodCard'
import { FilterGrid, FilterRow } from '@/components/FilterPanel'
import {
  formatEvalGuess,
  parseEvalInput,
  stepGroups,
  stepsFor,
  stepTitle,
  techniqueLead,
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

const INPUT =
  'bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-600 placeholder:text-zinc-600'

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
  const groups = stepGroups(asked)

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

  /** The step's points as rows of chips, and what they add up to under them. */
  function renderPoints(step: MoveStep) {
    const verdicts = log.verdicts?.[step.id]
    const mine = techniqueLead(step, verdicts, color)
    const theirs = techniqueLead(step, verdicts, color === 'white' ? 'black' : 'white')

    return (
      <div className="flex flex-col gap-2">
        <FilterGrid>
          {(step.points ?? []).map((point, index) => (
            <FilterRow key={point.id} label={`${index + 1}. ${point.label}`}>
              {VERDICTS.map(verdict => (
                <Chip
                  key={verdict}
                  active={verdicts?.[point.id] === verdict}
                  onClick={() =>
                    onChange(current => withVerdict(current, step.id, point.id, verdict))
                  }
                >
                  {verdict === 'equal' ? 'equal' : VERDICT_WORD[verdict]}
                </Chip>
              ))}
            </FilterRow>
          ))}
        </FilterGrid>

        {/*
          The hierarchy's answer, derived rather than asked: the highest point you lead on
          is what you play for, and the highest point they lead on is what you must not
          let grow. Saying it here is what makes pressing the chips the same act as
          deciding the plan.
        */}
        {(mine || theirs) && (
          <p className="text-xs text-zinc-400">
            {mine ? (
              <>
                Play for{' '}
                <span className="text-emerald-300 font-semibold">
                  {mine.point.label.toLowerCase()}
                </span>
              </>
            ) : (
              'No lead of yours yet'
            )}
            {theirs && (
              <>
                {' · '}keep {COLOR_LABEL[theirs.side]}&rsquo;s{' '}
                <span className="text-rose-300">{theirs.point.label.toLowerCase()}</span>{' '}
                from growing
              </>
            )}
          </p>
        )}
      </div>
    )
  }

  /** The number and the line it is the value of. */
  function renderEvaluation() {
    return (
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1.5">
          <span
            className="text-xs text-zinc-300"
            title="From White's side, which is the frame every board and engine reading in the app shows"
          >
            What is it worth?
          </span>
          <input
            defaultValue={formatEvalGuess(log.evaluation)}
            key={`eval-${log.ply}`}
            onBlur={event =>
              onChange(current => ({
                ...current,
                evaluation: parseEvalInput(event.target.value),
              }))
            }
            placeholder="+0.40"
            aria-label="What I think the position is worth, from White's side"
            className={`${INPUT} w-28 font-mono`}
          />
        </label>

        <label className="flex flex-col gap-1.5 flex-1 min-w-[16rem]">
          <span className="text-xs text-zinc-300">of the position after</span>
          <input
            value={log.line}
            onChange={event => onChange(current => ({ ...current, line: event.target.value }))}
            placeholder="Nd5 Bxe7 Qxe7 — the line the number is the value of"
            className={INPUT}
          />
        </label>
      </div>
    )
  }

  /** A gate: the branch, drawn where it is answered. */
  function renderGate() {
    return (
      <div className="flex items-center gap-2 flex-wrap pt-1">
        <Chip
          active={log.concrete}
          onClick={() => onChange(current => ({ ...current, concrete: true }))}
          title="Something concrete turned up — the steps marked quiet are not asked"
        >
          yes
        </Chip>
        <Chip
          active={!log.concrete}
          onClick={() => onChange(current => ({ ...current, concrete: false }))}
          title="Quiet — the steps marked quiet are asked"
        >
          no, it is quiet
        </Chip>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {/*
        Out of book, the fact is a line rather than a control: it is true of the whole
        rest of the game and you are not deciding it again on every move. It stays
        pressable because a mispress has to be undoable from the move it was made on.
      */}
      {!inBook ? (
        <div className="flex flex-wrap items-end justify-between gap-4">
          <p className="text-xs text-zinc-600">
            Past your preparation.{' '}
            <button
              type="button"
              onClick={() => onBook(false)}
              className="underline hover:text-zinc-300 transition-colors"
            >
              this move was still book
            </button>
          </p>

          <label className="flex items-center gap-2">
            <span className="text-xs uppercase tracking-wide text-zinc-500">Minutes</span>
            <input
              defaultValue={log.minutes === undefined ? '' : String(log.minutes)}
              key={`minutes-${log.ply}`}
              onBlur={event => {
                const value = Number(event.target.value.trim())
                onChange(current => {
                  const next = { ...current }
                  if (event.target.value.trim().length === 0 || !Number.isFinite(value)) {
                    delete next.minutes
                  } else {
                    next.minutes = Math.max(0, Math.round(value))
                  }
                  return next
                })
              }}
              placeholder="12"
              className={`${INPUT} w-20`}
            />
          </label>
        </div>
      ) : (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-zinc-500">Still in your preparation?</span>
          <Chip active onClick={() => onBook(false)} title="Still book">
            yes
          </Chip>
          <Chip
            active={false}
            onClick={() => onBook(true)}
            title="This is the move your preparation ran out at"
          >
            no, it runs out here
          </Chip>
        </div>
      )}

      {asked.length === 0 && (
        <p className="text-sm text-zinc-500">
          Nothing is asked of this move. {inBook ? 'Every step is off in book.' : ''}
        </p>
      )}

      {groups.map((group, position) => (
        <div
          key={`${group.name}:${position}`}
          className="border-l-2 border-zinc-800 pl-4 flex flex-col gap-3"
        >
          {group.name.length > 0 && (
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-xs font-mono text-zinc-500">{position + 1}</span>
              <span className="text-sm font-semibold text-zinc-100">{group.name}</span>
            </div>
          )}

          {group.steps.map(step => (
            <div key={step.id} className="flex flex-col gap-1.5">
              <label className="text-xs text-zinc-300" htmlFor={`${log.ply}-${step.id}`}>
                {stepTitle(step)}
              </label>

              {step.kind === 'chips' && renderPoints(step)}
              {/*
                Not in book: there you are recalling a move rather than judging a
                position, and a number written to fill a box would be scored by the
                post-mortem as an opinion you never held.
              */}
              {step.kind === 'eval' && !inBook && renderEvaluation()}
              {step.kind === 'gate' && renderGate()}
              {step.kind === 'calc' && step.prompt && (
                <p className="text-[11px] text-zinc-500">{step.prompt}</p>
              )}
              {step.kind === 'calc' && (
                <CalcLines
                  lines={log.calculations?.[step.id] ?? []}
                  onChange={lines =>
                    onChange(current => withCalculation(current, step.id, lines))
                  }
                />
              )}

              {/*
                A calculation is its lines, so it has no box of its own — unless the step
                was a written answer before its kind was changed and something is still
                written there, which must not quietly vanish.
              */}
              {(step.kind !== 'calc' || (log.answers[step.id] ?? '').length > 0) && (
                <textarea
                  id={`${log.ply}-${step.id}`}
                  value={log.answers[step.id] ?? ''}
                  onChange={event => setAnswer(step.id, event.target.value)}
                  rows={step.kind === 'text' && step.checklist ? 3 : 2}
                  placeholder={step.prompt}
                  className={`${INPUT} resize-y`}
                />
              )}
              {/* a chips step's checklist is the rows above it */}
              {step.checklist && step.kind !== 'chips' && (
                <StepChecklist lines={step.checklist} />
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
