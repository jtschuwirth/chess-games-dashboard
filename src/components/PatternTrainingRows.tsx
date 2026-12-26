import FilterRow from '@/components/FilterRow'
import Segmented from '@/components/ui/Segmented'
import { cardsOf } from '@/lib/internalise'
import type { DrillGoal, PatternRecord, PatternTraining } from '@/types/chess'

/** How one pattern is trained: played out against Stockfish, and asked about in Internalise. */
export default function PatternTrainingRows({
  pattern,
  onChange,
}: {
  pattern: PatternRecord
  onChange: (training: PatternTraining) => void
}) {
  const { drill, drillOff } = pattern
  return (
    <>
      <FilterRow label="Drill against Stockfish" title="Its examples are played out until they are won, held or lost">
        <Segmented<DrillGoal | undefined>
          label="Drill against Stockfish"
          options={[
            { value: undefined, label: 'Off' },
            { value: 'win', label: 'To win' },
            { value: 'draw', label: 'To draw' },
          ]}
          value={drill}
          onChange={next => onChange({ drill: next, drillOff })}
        />
      </FilterRow>
      {drill && pattern.examples.length === 0 && (
        <p className="text-sm text-mistake">Add an example, so there is a position to play.</p>
      )}
      {(drillOff || cardsOf(pattern).length > 0) && (
        <FilterRow label="Internalise" title="Does it still work with one thing changed, and why?">
          <Segmented<true | undefined>
            label="Internalise"
            options={[
              { value: undefined, label: 'Ask me' },
              { value: true, label: 'Leave out' },
            ]}
            value={drillOff}
            onChange={next => onChange({ drill, drillOff: next })}
          />
        </FilterRow>
      )}
    </>
  )
}
