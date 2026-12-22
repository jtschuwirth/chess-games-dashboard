'use client'

import { useState } from 'react'
import Button from '@/components/Button'
import { Field } from '@/components/Label'
import { Notice } from '@/components/ui/States'
import { CalcLinesView } from '@/components/CalcLines'
import { failureIds, failureLabel, sortSteps, stepAnswered, stepTitle, techniqueSummary } from '@/lib/daily'
import { calibration, failureTally, reviewRows } from '@/lib/daily-review'
import { STANDING_LABEL } from '@/lib/bands'
import { formatEval, markColor } from '@/lib/review'
import { withFrom } from '@/lib/nav'
import type { Calibration } from '@/lib/daily-review'
import type { DailyGame, GameRecord, MoveFailureId, MoveLog, MoveStep } from '@/types/chess'
import { INPUT } from '@/components/ui'


/** A centipawn gap written as pawns, which is how every other figure here reads. */
function pawns(cp: number): string {
  return `${(cp / 100).toFixed(2)}`
}

function CalibrationRow({ name, figures }: { name: string; figures: Calibration }) {
  return (
    <tr>
      <td>{name}</td>
      <td className="r">{figures.meanError === null ? 'None written' : pawns(figures.meanError)}</td>
      <td className="r">{figures.guessed === 0 ? '' : `${figures.rightBand} of ${figures.guessed}`}</td>
    </tr>
  )
}

/**
 * A finished daily game read against the engine.
 *
 * The panel is three things in the order they are asked. **Did I know where I stood** —
 * your estimates against the engine's, split by the gate, because a move where you
 * calculated a tactic and a move you judged quiet are two different skills. **Which
 * steps are failing** — the tally, which is the thing the whole exercise is for.
 * And then **the moves themselves**, only the ones with something to explain: a move
 * the engine marked, or one where your read of the position was a whole band out.
 *
 * It runs no engine of its own. The game is brought in as an ordinary game document and
 * analysed by the first pass the way any game is, one game at a time and on your press —
 * which is why the empty states here are links to that button rather than a second one.
 */
export default function DailyReviewPanel({
  steps,
  game,
  record,
  onFile,
  onBringIn,
  bringing,
  error,
}: {
  /** The loop the game was played through, which is the filing vocabulary. */
  steps: MoveStep[]
  game: DailyGame
  /** The game document this became, once it has been brought in. */
  record: GameRecord | null
  onFile: (ply: number, update: (current: MoveLog) => MoveLog) => void
  onBringIn: () => void
  bringing: boolean
  error?: string | null
}) {
  const [openPly, setOpenPly] = useState<number | null>(null)
  const [showAll, setShowAll] = useState(false)

  if (!game.finished || !game.result) {
    return <p className="text-sm text-ink-3">When the game is over, press Finish the game to compare it with the engine.</p>
  }

  if (!record) {
    return (
      <>
        <p className="text-base text-ink-2">
          Add the finished game to your games, analyse it there, and what the engine found shows here.
        </p>
        <Button onClick={onBringIn} busy={bringing} busyLabel="Adding…" className="self-start">
          Add to my games
        </Button>
        {error && <Notice tone="bad">{error}</Notice>}
      </>
    )
  }

  const href = withFrom(`/games/${record.id}`, `/daily/${game.id}`)

  if (!record.analysis) {
    return (
      <>
        <p className="text-base text-ink-2">The game is in your games, and not analysed yet.</p>
        <Button href={href} className="self-start">
          Open it to analyse
        </Button>
      </>
    )
  }

  const rows = reviewRows(game, record.analysis)
  const split = calibration(rows)
  const tally = failureTally(steps, Object.values(game.logs))
  const wanted = rows.filter(row => row.wants)
  const shown = showAll ? rows : wanted

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h3 className="text-base font-semibold text-ink">Did you know where you stood?</h3>
        <table className="tbl">
          <thead>
            <tr>
              <th>Your estimates</th>
              <th className="r">Off by, in pawns</th>
              <th className="r">Right idea</th>
            </tr>
          </thead>
          <tbody>
            <CalibrationRow name="Every move" figures={split.all} />
            <CalibrationRow name="Something concrete" figures={split.concrete} />
            <CalibrationRow name="Quiet" figures={split.quiet} />
          </tbody>
        </table>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-base font-semibold text-ink">Which step failed?</h3>
        {tally.rows.length === 0 ? (
          <p className="text-sm text-ink-3">
            {wanted.length === 0
              ? 'Nothing to explain: no move was marked and you read every position right.'
              : `${wanted.length} move${wanted.length === 1 ? '' : 's'} to explain below.`}
          </p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {tally.rows.map(row => (
              <li key={row.id} className="flex justify-between gap-3">
                <span className="text-ink-2 min-w-0">{row.label}</span>
                <span className="text-ink tabular-nums">{row.count}</span>
              </li>
            ))}
            {tally.unavoidable > 0 && (
              <li className="text-ink-3">{tally.unavoidable} more that no step would have caught.</li>
            )}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h3 className="text-base font-semibold text-ink">
            Moves to explain{' '}
            <span className="text-sm font-normal text-ink-3">
              {wanted.length} of {rows.length}
            </span>
          </h3>
          <Button kind="quiet" size="sm" onClick={() => setShowAll(current => !current)}>
            {showAll ? 'Only those to explain' : 'Show every move'}
          </Button>
        </div>

        {shown.length > 0 && (
          <div className="border border-line rounded-control divide-y divide-line">
            {shown.map(row => {
              const open = openPly === row.ply
              const log = row.log

              return (
                <div key={row.ply}>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenPly(current => (current === row.ply ? null : row.ply))}
                    className="w-full flex items-baseline gap-x-3 gap-y-1 px-3 py-2.5 text-left text-sm flex-wrap hover:bg-raised"
                  >
                    <span className="font-medium text-ink">
                      {row.moveNumber}.{row.san}
                      {row.mark && <span className={markColor(row.mark)}>{row.mark}</span>}
                    </span>
                    <span className="text-ink-2">
                      {row.guess === null ? 'No estimate' : `You said ${formatEval(row.guess, game.color)}`}
                      {row.cpBefore !== null && `, engine ${formatEval(row.cpBefore, game.color)}`}
                    </span>
                    {row.band && row.guessedBand && row.band !== row.guessedBand && (
                      <span className="text-ink-3">
                        read as {STANDING_LABEL[row.guessedBand]}, was {STANDING_LABEL[row.band]}
                      </span>
                    )}
                    <span className={`ml-auto ${log?.failed ? 'text-ink-2' : 'text-mistake'}`}>
                      {log?.failed ? failureLabel(steps, log.failed) : 'To explain'}
                    </span>
                  </button>

                  {open && (
                    <div className="px-3 pt-1 pb-4 flex flex-col gap-4">
                      {log === null ? (
                        <p className="text-sm text-ink-3">You wrote nothing for this move.</p>
                      ) : (
                        <dl className="flex flex-col gap-2 text-sm">
                          {sortSteps(steps)
                            .filter(step => stepAnswered(log, step))
                            .map(step => (
                              <div key={step.id}>
                                <dt className="text-ink-3">{stepTitle(step)}</dt>
                                <dd className="text-ink-2 whitespace-pre-wrap">
                                  {step.kind === 'chips' && techniqueSummary(step, log.verdicts?.[step.id])}
                                  {step.kind === 'calc' && log.calculations?.[step.id] && (
                                    <CalcLinesView lines={log.calculations[step.id]} />
                                  )}
                                  {log.answers[step.id]}
                                </dd>
                              </div>
                            ))}
                          {log.line.trim().length > 0 && (
                            <div>
                              <dt className="text-ink-3">The line behind your estimate</dt>
                              <dd className="text-ink-2">{log.line}</dd>
                            </div>
                          )}
                        </dl>
                      )}

                      <div className="grid sm:grid-cols-2 gap-3">
                        <Field label="Which step should have caught it?">
                          <select
                            value={log?.failed ?? ''}
                            onChange={event =>
                              onFile(row.ply, current => {
                                const next = { ...current }
                                const value = event.target.value
                                if (value.length === 0) delete next.failed
                                else next.failed = value as MoveFailureId
                                return next
                              })
                            }
                            className={INPUT}
                          >
                            <option value="">Not chosen</option>
                            {failureIds(steps).map(id => (
                              <option key={id} value={id}>
                                {failureLabel(steps, id)}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <Field label="What to do differently">
                          <input
                            value={log?.lesson ?? ''}
                            onChange={event =>
                              onFile(row.ply, current => {
                                const next = { ...current }
                                if (event.target.value.length === 0) delete next.lesson
                                else next.lesson = event.target.value
                                return next
                              })
                            }
                            className={INPUT}
                          />
                        </Field>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      <Button kind="default" href={href} className="self-start">
        Open the game
      </Button>
    </div>
  )
}
