'use client'

import { useState } from 'react'
import { exerciseLabel, scoreSummary, withTaskScore, worth } from '@/lib/plan'
import type { PlanTask, ScoreResult, TaskScore } from '@/types/chess'

/**
 * A task's exercises, one chip each — as many as the task's target.
 *
 * A press walks a chip down from unmarked: full marks, then a point less each press, to
 * nothing, then unmarked again. A puzzle is worth 1, so that is ✓ then ✕; a test problem
 * worth 3 goes 3, 2, 1, 0. What each is worth is set under *points*, and the wrong ones
 * are read off the chips by their number rather than typed out.
 */
export default function PlanTaskScore({
  task,
  onPatch,
}: {
  task: PlanTask
  onPatch: (update: (task: PlanTask) => PlanTask) => void
}) {
  const [pointing, setPointing] = useState(() => task.score?.results?.some(result => worth(result) > 1) ?? false)
  const score = task.score
  const summary = scoreSummary(score)

  /** The results padded to the target, so every exercise has a chip. */
  const results = (current: TaskScore | undefined, length: number): ScoreResult[] =>
    Array.from({ length: Math.max(length, current?.results.length ?? 0) }, (_, index) => ({
      ...current?.results[index],
    }))

  const setResult = (index: number, update: (result: ScoreResult) => ScoreResult) =>
    onPatch(current => {
      const next = results(current.score, current.target)
      next[index] = update(next[index])
      return withTaskScore(current, { ...current.score, results: next })
    })

  const cycle = (result: ScoreResult): ScoreResult => {
    const of = worth(result)
    const rest = result.of ? { of: result.of } : {}
    if (result.got === undefined) return { ...rest, got: of }
    if (result.got > 0) return { ...rest, got: result.got - 1 }
    return rest
  }

  const shown = results(score, task.target).slice(0, task.target)

  return (
    <div className="ml-[1.625rem] mr-6 flex flex-col gap-2 text-xs">
      <div className="flex items-center gap-x-3 gap-y-1.5 flex-wrap">
        <label className="flex items-center gap-1.5 text-zinc-500" title="The number of the first exercise; the rest follow it">
          first #
          <input
            type="number"
            min={0}
            value={score?.first ?? ''}
            placeholder="1"
            onChange={event => {
              const first = event.target.value === '' ? undefined : Number(event.target.value)
              onPatch(current => {
                const base: Partial<TaskScore> = { ...current.score }
                if (first === undefined) delete base.first
                else base.first = first
                return withTaskScore(current, base)
              })
            }}
            className="w-16 bg-zinc-950 border border-zinc-800 rounded-md px-2 py-1 text-zinc-100 outline-none focus:border-zinc-600 tabular-nums placeholder:text-zinc-700"
          />
        </label>
        <button
          type="button"
          onClick={() => setPointing(open => !open)}
          aria-pressed={pointing}
          className={`transition-colors ${pointing ? 'text-zinc-200' : 'text-zinc-500 hover:text-zinc-200'}`}
          title="Set how many points each exercise is worth"
        >
          points
        </button>
        {summary && (
          <span className="font-mono tabular-nums text-zinc-400">
            <span className="text-emerald-400">{summary.got}</span>/{summary.of}
            {summary.wrong.length > 0 && (
              <span className="text-red-300"> · wrong {summary.wrong.join(', ')}</span>
            )}
          </span>
        )}
      </div>

      <div className="flex gap-1.5 flex-wrap">
        {shown.map((result, index) => {
          const of = worth(result)
          const label = exerciseLabel(score, index)
          const tone =
            result.got === undefined
              ? 'border-zinc-800 text-zinc-500 hover:border-zinc-600'
              : result.got === of
                ? 'border-emerald-600/70 bg-emerald-500/15 text-emerald-200'
                : result.got === 0
                  ? 'border-red-600/70 bg-red-500/15 text-red-200'
                  : 'border-amber-500/70 bg-amber-500/15 text-amber-200'
          return pointing ? (
            <label
              key={index}
              className="flex items-center gap-1 border border-zinc-800 rounded-md pl-1.5 text-zinc-500"
              title={`What ${label} is worth`}
            >
              {label}
              <input
                type="number"
                min={1}
                max={99}
                value={of}
                onChange={event => {
                  const value = Math.max(1, Math.round(Number(event.target.value) || 1))
                  setResult(index, current => {
                    const next: ScoreResult = value === 1 ? {} : { of: value }
                    if (current.got !== undefined) next.got = Math.min(value, current.got)
                    return next
                  })
                }}
                aria-label={`Points ${label} is worth`}
                className="w-9 bg-zinc-950 rounded-r-md px-1 py-1 text-zinc-100 outline-none tabular-nums"
              />
            </label>
          ) : (
            <button
              key={index}
              type="button"
              onClick={() => setResult(index, cycle)}
              title={
                result.got === undefined
                  ? `${label}: not marked — press for full marks`
                  : `${label}: ${result.got} of ${of} — press to take a point off`
              }
              className={`min-w-9 px-1.5 py-1 rounded-md border font-mono tabular-nums transition-colors ${tone}`}
            >
              {label}
              {result.got !== undefined && (
                <span className="ml-1 opacity-80">
                  {of === 1 ? (result.got === 1 ? '✓' : '✕') : `${result.got}/${of}`}
                </span>
              )}
            </button>
          )
        })}
      </div>

    </div>
  )
}
