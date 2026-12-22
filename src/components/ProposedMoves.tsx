'use client'

import Button from '@/components/Button'
import { Label } from '@/components/Label'
import Segmented from '@/components/ui/Segmented'
import { MAX_LINE_PLIES, lineTokens, parseLine } from '@/lib/board'
import { type MoveTag } from '@/lib/analysis'
import { formatEval, isFault, lineSteps, markColor, verdictKey } from '@/lib/review'
import type { Color } from '@/types/chess'
import { INPUT as FIELD, TEXTAREA } from '@/components/ui'

/**
 * How a proposed move turned out when the engine looked at it.
 *
 * Both numbers are in your frame, like every stored evaluation in this app. `tag` is
 * null on a move that is not yours: whether a line gives something away is a judgement
 * about the player who would play it, and on your opponent's turn that is a statement
 * about them which this form is not making.
 */
export type Verdict = { cpBefore: number; cpAfter: number; tag: MoveTag | null } | 'failed'

/** A line being proposed. `input` is what you typed; it is parsed as you type. */
export interface ProposedRow {
  input: string
  why: string
  /**
   * A line you looked at and ruled out, rather than one you would play.
   *
   * "Nc6 does not work, they have Bxd4" is as much a part of a post-mortem as the move
   * you should have found, and there was nowhere to put it — written in as an
   * alternative it came back marked correct in the drill.
   */
  rejected?: boolean
}

export const EMPTY_ROW: ProposedRow = { input: '', why: '' }


/**
 * The lines you would play, with the engine's reading of each.
 *
 * Shared by the two kinds of review entry. On a mistake these are what you should have
 * played and the engine's verdict is the point — an idea that answers a blunder with
 * another blunder is worth knowing about before you write it down as the lesson. On a
 * note they are the moves you were choosing between, and the verdict is just context.
 *
 * It renders rows and reads verdicts; it does not run the engine. The owner collects
 * every line on screen into one debounced pass, so typing does not queue work and a
 * move proposed twice is only judged once.
 */
export default function ProposedMoves({
  label,
  hint,
  ply,
  rows,
  fenBefore,
  color,
  verdicts,
  onChange,
  linePlaceholder,
  whyPlaceholder,
  addLabel,
}: {
  label: string
  hint?: string
  ply: number
  rows: ProposedRow[]
  /** The position the lines start from, or null when the ply is not in the game. */
  fenBefore: string | null
  /** Whose game it is, so the evaluations read from White's side either way. */
  color: Color
  /** The engine's reading of each move; without it the moves are listed unread. */
  verdicts?: Record<string, Verdict>
  onChange: (rows: ProposedRow[]) => void
  linePlaceholder: string
  whyPlaceholder: string
  addLabel: string
}) {
  const setRow = (index: number, changes: Partial<ProposedRow>) =>
    onChange(rows.map((row, at) => (at === index ? { ...row, ...changes } : row)))

  return (
    <div className="flex flex-col gap-2">
      <Label hint={hint}>{label}</Label>

      {rows.map((row, index) => {
        const parsed = fenBefore ? parseLine(fenBefore, row.input) : null
        const played = parsed && parsed.line.length > 0 ? parsed : null
        const steps = played && fenBefore ? lineSteps(fenBefore, played.line, played.fens) : []

        return (
          <div
            key={index}
            className="flex flex-col gap-2 border-l-2 border-line-strong pl-3"
          >
            <div className="flex gap-2 items-start max-sm:flex-wrap">
              <input
                value={row.input}
                onChange={event => setRow(index, { input: event.target.value })}
                placeholder={linePlaceholder}
                aria-label="Line"
                className={`${FIELD} flex-1 min-w-0 ${
                  parsed?.invalid ? 'border-loss/40' : ''
                } ${row.rejected ? 'text-ink-2 line-through decoration-line-strong' : ''}`}
              />

              {/* the default has to be visible: an unmarked row would read as a move you recommend */}
              <Segmented
                label="Which kind of line"
                value={row.rejected === true}
                onChange={rejected => setRow(index, { rejected })}
                options={[
                  { value: false, label: 'Would play', title: 'A line you would play' },
                  {
                    value: true,
                    label: 'Ruled out',
                    title: 'A line you looked at and ruled out. It is kept, and never offered as your answer in practice',
                  },
                ]}
              />
              <Button
                kind="quiet"
                icon="trash"
                aria-label="Remove this line"
                title="Remove this line"
                onClick={() => onChange(rows.filter((entry, at) => at !== index))}
              />
            </div>

            {/*
              Every move of the line, each with its own reading.
              
              Only the first used to be judged, on the grounds that the rest depends on
              the opponent playing along — true about what the line *commits* you to,
              and the wrong thing to hang a reading on: a plan that goes wrong at move
              four is wrong, and the form said nothing about move four. The moves are a
              row of their own so a long line wraps as moves rather than as a sentence.
            */}
            {steps.length > 0 && (
              <div className="flex gap-x-3 gap-y-1 flex-wrap text-sm">
                {steps.map((step, at) => {
                  const verdict = verdicts?.[verdictKey(step.before, step.san)]
                  const prefix = lineTokens(ply, played!.line)[at].prefix

                  return (
                    <span key={at} className="inline-flex items-baseline gap-1">
                      {prefix && <span className="text-ink-3">{prefix}</span>}
                      <span
                        className={
                          verdict && verdict !== 'failed' && verdict.tag !== null
                            ? isFault(verdict.tag)
                              ? markColor(verdict.tag)
                              : 'text-win'
                            : 'text-ink-2'
                        }
                      >
                        {step.san}
                        {verdict && verdict !== 'failed' && verdict.tag !== null && isFault(verdict.tag)
                          ? verdict.tag
                          : ''}
                      </span>
                      {verdicts && <span
                        className="text-ink-3"
                        title={
                          verdict === undefined
                            ? undefined
                            : verdict === 'failed'
                              ? 'The engine did not answer for this one'
                              : verdict.tag === null
                                ? `Where ${step.san} leaves the game, from White's side`
                                : isFault(verdict.tag)
                                  ? `${step.san} gives something away`
                                  : `${step.san} is a good move`
                        }
                      >
                        {verdict === undefined
                          ? '…'
                          : verdict === 'failed'
                            ? '—'
                            : `${formatEval(verdict.cpBefore, color)} to ${formatEval(verdict.cpAfter, color)}`}
                      </span>}
                    </span>
                  )
                })}
              </div>
            )}

            <div className="flex items-center gap-3 flex-wrap text-sm">
              {parsed?.invalid && (
                <span className="text-loss">
                  {played ? 'The line stops at' : 'Not legal here:'} {parsed.invalid}
                </span>
              )}
              {parsed?.tooLong && (
                <span className="text-mistake">
                  Lines stop at {MAX_LINE_PLIES / 2} moves each
                </span>
              )}
            </div>

            <textarea
              value={row.why}
              onChange={event => setRow(index, { why: event.target.value })}
              rows={2}
              aria-label="Why this line"
              placeholder={row.rejected ? 'They have Bxd4 and the knight is just lost' : whyPlaceholder}
              className={TEXTAREA}
            />
          </div>
        )
      })}

      <Button
        kind="default"
        size="sm"
        icon="plus"
        onClick={() => onChange([...rows, EMPTY_ROW])}
        className="self-start"
      >
        {addLabel}
      </Button>
    </div>
  )
}
