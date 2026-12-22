'use client'

import { useState } from 'react'
import { INPUT } from '@/components/ui'
import Icon from '@/components/ui/Icon'
import Segmented from '@/components/ui/Segmented'
import { exerciseLabel, withTaskScore, worth } from '@/lib/plan'
import type { PlanTask, ScoreResult, TaskScore } from '@/types/chess'

/**
 * A task's exercises, one chip each — as many as the task's target.
 *
 * A press walks a chip down from unmarked: full marks, then a point less each press, to
 * nothing, then unmarked again. A puzzle is worth 1, so that is right then wrong; a test problem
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

  return (
    <div className="pl-6 flex flex-col gap-3">
      <div className="flex items-center gap-x-4 gap-y-2 flex-wrap">
        <Segmented
          label="What a press does"
          value={pointing ? 'points' : 'mark'}
          options={[
            { value: 'mark', label: 'Mark' },
            { value: 'points', label: 'Set points' },
          ]}
          onChange={value => setPointing(value === 'points')}
        />
        <label className="flex items-center gap-2 text-sm text-ink-2" title="The rest are numbered from it">
          First number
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
            className={`${INPUT} w-20`}
          />
        </label>
      </div>

      {pointing && (
        <div className="flex items-center gap-2 flex-wrap text-sm text-ink-2">
          Every exercise is worth
          <Segmented
            label="What every exercise is worth"
            value={String([1, 2, 3, 4, 5].find(value => shown.every(result => worth(result) === value)) ?? '')}
            options={[1, 2, 3, 4, 5].map(value => ({ value: String(value), label: String(value) }))}
            onChange={value => setAll(Number(value))}
          />
          <span className="text-ink-3">Press one below to change it alone.</span>
        </div>
      )}

      <div className="flex gap-1.5 flex-wrap">
        {shown.map((result, index) => {
          const of = worth(result)
          const label = exerciseLabel(score, index)
          const got = result.got
          const tone =
            pointing || got === undefined
              ? 'border-line-strong text-ink-2 hover:text-ink'
              : got === of
                ? 'border-win bg-fill-win-soft text-win'
                : got === 0
                  ? 'border-loss bg-fill-loss-soft text-loss'
                  : 'border-mistake bg-fill-mistake text-mistake'
          return (
            <button
              key={index}
              type="button"
              onClick={() =>
                setResult(index, current => (pointing ? worthOf(current, (worth(current) % 5) + 1) : cycle(current)))
              }
              title={
                pointing
                  ? `${label} is worth ${of}. Press for ${(of % 5) + 1}.`
                  : got === undefined
                    ? `${label} is not marked. Press for full marks.`
                    : `${label}: ${got} of ${of}. Press to take a point off.`
              }
              className={`min-w-[3.25rem] h-8 max-nav:h-10 px-2 rounded-control border text-sm flex items-center justify-center gap-1.5 transition-colors ${tone}`}
            >
              {label}
              {pointing ? (
                <span className="text-xs">
                  {of} {of === 1 ? 'point' : 'points'}
                </span>
              ) : got === undefined ? (
                of > 1 && <span className="text-xs">of {of}</span>
              ) : of === 1 ? (
                <Icon name={got === 1 ? 'check' : 'close'} size="w-3.5 h-3.5" />
              ) : (
                `${got}/${of}`
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
