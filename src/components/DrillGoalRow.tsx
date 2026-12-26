import FilterRow from '@/components/FilterRow'
import Segmented from '@/components/ui/Segmented'
import type { DrillGoal } from '@/types/chess'

/** Whether an example is played out against Stockfish, and to what. */
export default function DrillGoalRow({
  label = 'Drill against Stockfish',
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
