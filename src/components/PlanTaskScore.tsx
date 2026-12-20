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
  // marking is what the panel is opened for; setting what each is worth is done once
  const [pointing, setPointing] = useState(false)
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

  /** Worth `value`, keeping what was scored where it still fits. */
  const worthOf = (result: ScoreResult, value: number): ScoreResult => {
    const next: ScoreResult = value === 1 ? {} : { of: value }
    if (result.got !== undefined) next.got = Math.min(value, result.got)
    return next
  }

  const setAll = (value: number) =>
    onPatch(current =>
      withTaskScore(current, {
        ...current.score,
        results: results(current.score, current.target).map(result => worthOf(result, value)),
      }),
    )

  const mode = (on: boolean) =>
    `px-2.5 py-1 rounded-md transition-colors ${
      on ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-200'
    }`

  return (
    <div className="ml-[1.625rem] mr-6 flex flex-col gap-2.5 text-xs border-l-2 border-zinc-800 pl-3 py-1">
      <div className="flex items-center gap-x-4 gap-y-2 flex-wrap">
        <div className="flex items-center rounded-lg border border-zinc-800 p-0.5" role="group" aria-label="What a press does">
          <button type="button" onClick={() => setPointing(false)} aria-pressed={!pointing} className={mode(!pointing)}>
            Mark
          </button>
          <button type="button" onClick={() => setPointing(true)} aria-pressed={pointing} className={mode(pointing)}>
            Points
          </button>
        </div>

        <label className="flex items-center gap-1.5 text-zinc-500" title="The number of the first exercise; the rest follow it">
          from #
          <input
            inputMode="numeric"
            value={score?.first ?? ''}
            placeholder="1"
            onChange={event => {
              const digits = event.target.value.replace(/\D/g, '')
              onPatch(current => {
                const base: Partial<TaskScore> = { ...current.score }
                if (digits === '') delete base.first
                else base.first = Number(digits)
                return withTaskScore(current, base)
              })
            }}
            aria-label="Number of the first exercise"
            className="w-14 bg-transparent border-b border-zinc-700 focus:border-zinc-400 px-1 py-0.5 text-zinc-100 outline-none tabular-nums placeholder:text-zinc-600"
          />
        </label>

        {summary && (
          <span className="ml-auto flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-sm">
              <span className="text-emerald-400">{summary.got}</span>
              <span className="text-zinc-500">/{summary.of}</span>
            </span>
            {summary.wrong.length > 0 && (
              <span className="text-red-300/90 font-sans">wrong {summary.wrong.join(', ')}</span>
            )}
          </span>
        )}
      </div>

      {pointing && (
        <div className="flex items-center gap-1.5 text-zinc-500">
          <span>Every exercise worth</span>
          {[1, 2, 3, 4, 5].map(value => (
            <button
              key={value}
              type="button"
              onClick={() => setAll(value)}
              className={`w-7 py-0.5 rounded-md border tabular-nums transition-colors ${
                shown.every(result => worth(result) === value)
                  ? 'border-sky-500/70 bg-sky-500/15 text-sky-200'
                  : 'border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
              }`}
            >
              {value}
            </button>
          ))}
          <span className="text-zinc-600">· or press one to change it alone</span>
        </div>
      )}

      <div className="flex gap-1.5 flex-wrap">
        {shown.map((result, index) => {
          const of = worth(result)
          const label = exerciseLabel(score, index)
          const tone = pointing
            ? of > 1
              ? 'border-sky-500/60 bg-sky-500/10 text-sky-200 hover:border-sky-400'
              : 'border-zinc-700 text-zinc-300 hover:border-zinc-500'
            : result.got === undefined
              ? 'border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
              : result.got === of
                ? 'border-emerald-600/70 bg-emerald-500/15 text-emerald-200'
                : result.got === 0
                  ? 'border-red-600/70 bg-red-500/15 text-red-200'
                  : 'border-amber-500/70 bg-amber-500/15 text-amber-200'
          const mark = pointing
            ? `${of} pt${of === 1 ? '' : 's'}`
            : result.got === undefined
              ? of > 1
                ? `/${of}`
                : ''
              : of === 1
                ? result.got === 1
                  ? '✓'
                  : '✕'
                : `${result.got}/${of}`
          return (
            <button
              key={index}
              type="button"
              onClick={() =>
                setResult(index, current => (pointing ? worthOf(current, (worth(current) % 5) + 1) : cycle(current)))
              }
              title={
                pointing
                  ? `${label} is worth ${of} — press for ${(of % 5) + 1}`
                  : result.got === undefined
                    ? `${label}: not marked — press for full marks`
                    : `${label}: ${result.got} of ${of} — press to take a point off`
              }
              className={`min-w-[3.25rem] h-8 px-2 rounded-lg border flex items-center justify-center gap-1.5 font-mono tabular-nums transition-colors ${tone}`}
            >
              <span>{label}</span>
              {mark && <span className={pointing || result.got === undefined ? 'text-[10px] opacity-60' : 'opacity-90'}>{mark}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
