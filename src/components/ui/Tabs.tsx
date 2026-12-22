/** The parts of one page, underlined where you are. */
export default function Tabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
}: {
  label: string
  tabs: { value: T; label: string; count?: number }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-6 shadow-[inset_0_-1px_0_var(--color-line)] overflow-x-auto [scrollbar-width:none]">
      {tabs.map(tab => {
        const on = tab.value === value
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(tab.value)}
            className={`pb-[11px] pt-0.5 text-base whitespace-nowrap border-b-2 -outline-offset-2 transition-colors ${
              on ? 'text-ink font-medium border-action' : 'text-ink-2 border-transparent hover:text-ink'
            }`}
          >
            {tab.label}
            {tab.count !== undefined && <span className="ml-[5px] text-sm font-normal text-ink-3">{tab.count}</span>}
          </button>
        )
      })}
    </div>
  )
}
