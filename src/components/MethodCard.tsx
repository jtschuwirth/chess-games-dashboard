import Button from '@/components/Button'
import { EmptyState } from '@/components/ui/States'
import { MOVE_STEP_WHEN, stepGroups, stepTitle } from '@/lib/daily'
import type { MoveStep } from '@/types/chess'

/**
 * The move loop, written out. It draws the step documents the form asks, so a step you
 * reword is reworded on both at once.
 */
export default function MethodCard({ steps, editHref }: { steps: MoveStep[]; editHref: string }) {
  if (steps.length === 0) {
    return (
      <EmptyState title="No steps yet" action={<Button href={editHref}>Write the steps</Button>}>
        Write your own, or start from the method the app comes with.
      </EmptyState>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {stepGroups(steps).map((group, position) => (
        <div key={`${group.name}:${position}`} className="flex flex-col gap-2">
          {group.name.length > 0 && <h3 className="text-base font-semibold text-ink">{group.name}</h3>}
          <ol className="flex flex-col gap-3">
            {group.steps.map(step => (
              <li key={step.id} className="flex flex-col gap-1">
                <span className="text-base text-ink">
                  {stepTitle(step)}
                  {step.when !== 'always' && (
                    <span className="text-sm text-ink-3"> {MOVE_STEP_WHEN[step.when]}</span>
                  )}
                </span>
                {step.kind === 'chips' && (
                  <ol className="list-decimal pl-5 text-sm text-ink-2">
                    {(step.points ?? [])
                      .filter(point => point.label)
                      .map(point => (
                        <li key={point.id}>{point.label}</li>
                      ))}
                  </ol>
                )}
                <StepChecklist lines={step.checklist ?? []} />
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  )
}

/** A step's checklist, drawn the same here and under the box on the form. */
export function StepChecklist({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null
  return (
    <ul className="list-disc pl-5 flex flex-col gap-0.5 text-sm text-ink-2">
      {lines.map((line, at) => (
        <li key={at}>{line}</li>
      ))}
    </ul>
  )
}
