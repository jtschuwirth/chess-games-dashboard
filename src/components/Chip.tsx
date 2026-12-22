/**
 * A many-choice value: outlined, and blue when on. A row that can only hold one value is
 * `Segmented`, so the two kinds are told apart before anything is pressed.
 */
export default function Chip({
  active,
  onClick,
  disabled,
  children,
  title,
  partial,
  excluded,
  count,
}: {
  active: boolean
  /** Some of what this chip stands for is on and some is not: a class with one of its controls picked. */
  partial?: boolean
  /** Pressed the other way: what this chip names must not be there. */
  excluded?: boolean
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
  title?: string
  /** Only on the chips above a list. A filter's chips show none. */
  count?: number
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-pressed={active || Boolean(excluded)}
      className={`inline-flex items-center gap-1.5 h-[30px] max-nav:h-[38px] px-[11px] text-sm whitespace-nowrap rounded-control border transition-colors disabled:opacity-45 disabled:cursor-default ${
        active
          ? 'bg-fill-you border-you text-you'
          : excluded
            ? 'border-loss text-loss'
            : partial
              ? 'border-you/50 text-you'
              : 'border-line-strong text-ink-2 enabled:hover:text-ink enabled:hover:bg-raised'
      }`}
    >
      {children}
      {count !== undefined && <span className={`text-xs ${active ? '' : 'text-ink-3'}`}>{count}</span>}
    </button>
  )
}
