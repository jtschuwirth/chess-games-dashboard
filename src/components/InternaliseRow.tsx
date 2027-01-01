import FilterRow from '@/components/FilterRow'
import Segmented from '@/components/ui/Segmented'

/** Whether Internalise asks about a pattern. */
export default function InternaliseRow({ off, onChange }: { off: boolean; onChange: (off: boolean) => void }) {
  return (
    <FilterRow label="Internalise" title="Does it work in the position shown, and why?">
      <Segmented
        label="Internalise"
        options={[
          { value: false, label: 'Ask me' },
          { value: true, label: 'Leave out' },
        ]}
        value={off}
        onChange={onChange}
      />
    </FilterRow>
  )
}
