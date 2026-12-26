import FilterRow from '@/components/FilterRow'
import Segmented from '@/components/ui/Segmented'
import { MAIA_MAX } from '@/lib/maia'
import type { ExampleDrill } from '@/lib/pattern'
import type { DrillGoal } from '@/types/chess'

/** Whether an example is played out against the engine, and to what. */
export default function DrillGoalRow({
  label = 'Drill this position',
  inline,
  value,
  onChange,
}: {
  label?: string
  inline?: boolean
  /** `mixed` lights none of them: the examples it stands for do not agree. */
  value: DrillGoal | 'mixed' | undefined
  onChange: (goal: DrillGoal | undefined) => void
}) {
  return (
    <FilterRow inline={inline} label={label} title="Played out until it is won, held or lost">
      <Segmented<DrillGoal | 'mixed' | undefined>
        label={label}
        options={[
          { value: undefined, label: 'Off' },
          { value: 'win', label: 'To win' },
          { value: 'draw', label: 'To draw' },
        ]}
        value={value}
        onChange={next => next !== 'mixed' && onChange(next)}
      />
    </FilterRow>
  )
}

/** One example's drill: to what, and once it is drilled, against whom. */
export function ExampleDrillRows({ line, onChange }: { line: ExampleDrill; onChange: (changes: ExampleDrill) => void }) {
  return (
    <div className="flex flex-col gap-2.5">
      <DrillGoalRow inline value={line.drill} onChange={drill => onChange({ drill })} />
      {line.drill && (
        <FilterRow
          inline
          label="Against"
          title="Maia plays like a strong person, for a position where Stockfish gives up or shuffles instead of testing you"
        >
          <Segmented<'maia' | undefined>
            label="Against"
            options={[
              { value: undefined, label: 'Stockfish' },
              { value: 'maia', label: `Maia ${MAIA_MAX}` },
            ]}
            value={line.drillBot}
            onChange={drillBot => onChange({ drillBot })}
          />
        </FilterRow>
      )}
    </div>
  )
}
