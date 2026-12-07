'use client'

import Link from 'next/link'
import { MOVE_STEP_WHEN, stepGroups, stepTitle } from '@/lib/daily'
import type { MoveStep } from '@/types/chess'

/**
 * The move loop, written out — your loop, read off the step documents.
 *
 * It renders the steps rather than describing them, the rule the transition table and the
 * game-shape panel already follow: an explanation written separately explains what the
 * method used to be. The form asks the same documents, so a step you reword is reworded
 * on both at once, which is the only way the two can be trusted to agree.
 *
 * A step whose condition is not `always` says so on its own row, because the branches are
 * the one thing worth internalising about the procedure and reading it as a straight list
 * hides them.
 */
export default function MethodCard({
  steps,
  editHref,
}: {
  steps: MoveStep[]
  editHref?: string
}) {
  if (steps.length === 0) {
    return (
      <p className="text-sm text-zinc-500 max-w-xl">
        There is no loop yet.{' '}
        {editHref ? (
          <Link href={editHref} className="text-zinc-300 underline">
            Write the steps
          </Link>
        ) : (
          'Write the steps'
        )}
        , or start from the method the app shipped with and change it from there.
      </p>
    )
  }

  const groups = stepGroups(steps)

  return (
    <div className="flex flex-col gap-3">
      {groups.map((group, position) => (
        <div
          key={`${group.name}:${position}`}
          className="border-l-2 border-zinc-800 pl-4 flex flex-col gap-2"
        >
          {group.name.length > 0 && (
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-xs font-mono text-zinc-500">{position + 1}</span>
              <span className="text-sm font-semibold text-zinc-100">{group.name}</span>
            </div>
          )}

          <ol className="flex flex-col gap-2">
            {group.steps.map((step, index) => {
              const points =
                step.kind === 'chips' ? (step.points ?? []).filter(point => point.label) : []
              const checklist = step.checklist ?? []
              return (
                <li key={step.id} className="text-xs text-zinc-200 flex gap-2">
                  <span className="text-zinc-600 font-mono shrink-0">
                    {position + 1}.{index + 1}
                  </span>
                  <div className="min-w-0 flex flex-col gap-1">
                    <span>
                      <span className="font-medium text-zinc-100">{stepTitle(step)}</span>
                      {step.when !== 'always' && (
                        <span className="text-zinc-500"> · {MOVE_STEP_WHEN[step.when]}</span>
                      )}
                    </span>
                    {/*
                      The points are a hierarchy, so they are numbered; the checklist is a
                      list of things to look for, so it is bulleted. Either way one to a
                      line, a step brighter than the condition beside the title — they are
                      what the step actually asks you to do.
                    */}
                    {points.length > 0 && (
                      <ol className="flex flex-col gap-0.5 text-zinc-400">
                        {points.map((point, rank) => (
                          <li key={point.id} className="flex gap-2">
                            <span className="text-zinc-600 font-mono w-3 shrink-0 text-right">
                              {rank + 1}
                            </span>
                            <span className="min-w-0">{point.label}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                    <StepChecklist lines={checklist} />
                  </div>
                </li>
              )
            })}
          </ol>
        </div>
      ))}
    </div>
  )
}

/**
 * A step's checklist, one thing to look for to a line.
 *
 * Exported because the form draws the same list under the box it belongs to — the method
 * card and the form reading a checklist two different ways would be the drift the two
 * share step documents to avoid.
 */
export function StepChecklist({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null
  return (
    <ul className="flex flex-col gap-0.5 text-xs text-zinc-400">
      {lines.map((line, at) => (
        <li key={at} className="flex gap-2">
          <span
            aria-hidden="true"
            className="mt-[0.45rem] w-1 h-1 rounded-full bg-zinc-600 shrink-0"
          />
          <span className="min-w-0">{line}</span>
        </li>
      ))}
    </ul>
  )
}
