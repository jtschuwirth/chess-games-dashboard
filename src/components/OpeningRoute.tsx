import ColorDot from '@/components/ColorDot'
import Icon from '@/components/ui/Icon'
import type { RouteStep } from '@/lib/opening'

/**
 * How a game got to the saved line it ended up in. A chevron is a game that played its way
 * down its own chain; "transposing to" is the same destination reached by a move order
 * saved for something else, so a game with nothing to report has nothing added to it.
 *
 * The colour is one dot, at the first step that names a side: every step after it is that
 * side too, because `canNest` will not file a Black line under a White parent.
 */
export default function OpeningRoute({
  steps,
  className = 'text-ink-2',
  dot = true,
}: {
  steps: RouteStep[]
  /** Off where the side is already drawn beside it. */
  dot?: boolean
  className?: string
}) {
  const transposed = steps.filter(step => step.transposed)
  /* the first step that names a side; every step past it is the same one */
  const colored = steps.findIndex(step => step.color !== 'any')

  return (
    <span className={className} title={title(steps, transposed)}>
      {steps.map((step, index) => (
        <span key={`${step.name}-${index}`}>
          {index > 0 &&
            (step.transposed ? (
              <span className="text-ink-3"> transposing to </span>
            ) : (
              <Icon name="right" size="w-3 h-3" className="inline-block mx-1 -mt-px text-ink-3" />
            ))}
          {dot && index === colored && <ColorDot color={step.color} className="mr-1.5 -mt-px" />}
          {step.name}
        </span>
      ))}
    </span>
  )
}

/**
 * The whole route in words.
 *
 * A route whose *first* step is the transposition has no saved line in front of it to
 * have come from — nothing you have written down was played — so it says that instead
 * of naming a predecessor it does not have.
 *
 * What it transposed *into* can be several names: a line whose parents were skipped
 * brings them along, and they are the rest of one destination rather than steps of
 * their own. So the sentence takes the whole run — the arrow and every `under` step
 * after it — and reads "into with 4.Nf3 › 5. c3", which is the thing that was reached.
 */
function title(steps: RouteStep[], transposed: RouteStep[]): string {
  if (transposed.length === 0) return 'The saved lines this game played through'

  return transposed
    .map(step => {
      const at = steps.indexOf(step)
      const into: string[] = []
      for (let next = at; next < steps.length; next++) {
        into.push(steps[next].name)
        if (!steps[next].under) break
      }

      const from = steps[at - 1]
      const name = into.join(', ')
      return from
        ? `Transposed into ${name} from ${from.name}`
        : `Reached ${name} by a move order you have not saved`
    })
    .join('. ')
}
