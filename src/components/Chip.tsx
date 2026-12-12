/**
 * A many-choice filter value: outlined, and green when on. One-choice rows are
 * `Segmented` in `FilterPanel` instead, so the look of every filter lives in two places.
 */
export default function Chip({
  active,
  onClick,
  disabled,
  children,
  title,
  partial,
  excluded,
}: {
  active: boolean
  /** Some of what this chip stands for is on and some is not — a class with one of its controls picked. */
  partial?: boolean
  /** Pressed the other way: what this chip names must not be there. */
  excluded?: boolean
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
  title?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 h-9 sm:h-[30px] px-3 text-[13px] font-medium rounded-lg border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
        active
          ? 'bg-emerald-400/10 border-emerald-400/55 text-emerald-200'
          : excluded
            ? 'bg-rose-400/10 border-rose-400/50 text-rose-200'
          : partial
            ? 'bg-emerald-400/5 border-emerald-400/30 text-emerald-100/80 hover:border-emerald-400/50'
            : 'border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
      }`}
    >
      {children}
    </button>
  )
}
