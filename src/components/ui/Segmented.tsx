/** Exactly one of a few: a dark track with the picked value raised in it. */
export default function Segmented<T>({
  label,
  options,
  value,
  onChange,
}: {
  /** For screen readers: what the group is choosing. */
  label: string
  options: { value: T; label: React.ReactNode; title?: string; disabled?: boolean }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex flex-wrap self-start max-w-full p-0.5 rounded-control bg-inset border border-line-strong"
    >
      {options.map(option => {
        const on = option.value === value
        return (
          <button
            key={String(option.value)}
            type="button"
            onClick={() => onChange(option.value)}
            disabled={option.disabled && !on}
            aria-pressed={on}
            title={option.title}
            className={`inline-flex items-center gap-1.5 h-7 max-nav:h-[34px] px-3 rounded-tag text-sm whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-default ${
              on ? 'bg-raised text-ink font-medium ring-1 ring-inset ring-line-strong' : 'text-ink-2 enabled:hover:text-ink'
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
