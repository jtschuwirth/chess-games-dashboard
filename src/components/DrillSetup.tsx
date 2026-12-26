import Button from '@/components/Button'
import Chip from '@/components/Chip'
import FilterRow from '@/components/FilterRow'
import Panel from '@/components/Section'
import { RECORD_HINT, RECORD_LABEL, RECORD_STATES, inRecordState, type RecordState } from '@/lib/drill'
import type { DrillStat } from '@/types/chess'

/** What to be drilled on: the rows that narrow it, and beside them how much is left and Start. */
export default function DrillSetup({
  narrowed,
  onReset,
  count,
  noun,
  patterns,
  onStart,
  children,
}: {
  narrowed: boolean
  onReset: () => void
  count: number
  noun: string
  /** How many patterns they come from, where they come from patterns. */
  patterns?: number
  onStart: () => void
  children: React.ReactNode
}) {
  return (
    <div className="grid gap-6 nav:grid-cols-[minmax(0,1fr)_320px] items-start">
      <Panel
        flush
        title="Narrow them down"
        actions={
          narrowed && (
            <Button kind="quiet" onClick={onReset}>
              Reset
            </Button>
          )
        }
      >
        <div className="p-4 nav:p-5 flex flex-col gap-5">{children}</div>
      </Panel>
      <div className="max-nav:sticky max-nav:bottom-0 max-nav:z-20 max-nav:-mx-4 nav:sticky nav:top-6">
        <section className="bg-surface border border-line max-nav:border-x-0 max-nav:border-b-0 nav:rounded-card px-4 py-3 nav:p-5 flex nav:flex-col max-nav:items-center gap-4">
          <div className="max-nav:shrink-0">
            <div className="text-lg nav:text-2xl font-semibold text-ink">{count}</div>
            <div className="text-sm text-ink-3">
              {noun}
              {count === 1 ? '' : 's'}
              {patterns !== undefined && ` from ${patterns} pattern${patterns === 1 ? '' : 's'}`}
            </div>
          </div>
          <Button size="lg" className="w-full" disabled={count === 0} onClick={onStart}>
            Start
          </Button>
        </section>
      </div>
    </div>
  )
}

/** How you did on them before: any of the ones picked. */
export function RecordRow({
  stats,
  picked,
  onChange,
  noun,
}: {
  /** The record of each thing being narrowed, with the other rows in force and not this one. */
  stats: (DrillStat | null)[]
  picked: RecordState[]
  onChange: (record: RecordState[]) => void
  noun: string
}) {
  return (
    <FilterRow label="Your record" title={`How you did on these ${noun}s before`}>
      {RECORD_STATES.map(state => {
        const on = picked.includes(state)
        const count = stats.filter(stat => inRecordState(stat, state)).length
        return (
          <Chip
            key={state}
            active={on}
            disabled={count === 0 && !on}
            title={`${RECORD_HINT[state]}: ${count} ${noun}${count === 1 ? '' : 's'}`}
            onClick={() => onChange(RECORD_STATES.filter(other => (other === state) !== picked.includes(other)))}
          >
            {RECORD_LABEL[state]}
          </Chip>
        )
      })}
    </FilterRow>
  )
}
