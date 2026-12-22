/**
 * Worth meeting again — the mark that says which positions you want drilled.
 *
 * One component, because it is the same judgement on two documents: a review entry's
 * move and a whole sheet of exercises. The hue would otherwise be the thing to drift,
 * and a mark meaning two shades of the same thing is a mark you have to stop and read.
 *
 * Drawn rather than set as a character, so filled and hollow read apart in every font.
 */
export default function StarToggle({
  on,
  onToggle,
  label,
  title,
  size = 'w-[18px] h-[18px]',
}: {
  on: boolean
  onToggle: () => void
  /** What starring this one means, for the screen reader and the tooltip. */
  label: string
  /** Overrides the tooltip where the state wants spelling out. */
  title?: string
  size?: string
}) {
  const said = title ?? (on ? `Starred. ${label}` : label)

  return (
    <button
      type="button"
      onClick={onToggle}
      title={said}
      aria-label={said}
      aria-pressed={on}
      className={`shrink-0 inline-flex items-center justify-center w-[34px] h-[34px] max-nav:w-10 max-nav:h-10 rounded-control hover:bg-raised transition-colors ${
        on ? 'text-action' : 'text-ink-3 hover:text-ink'
      }`}
    >
      <svg viewBox="0 0 24 24" className={size} aria-hidden="true">
        <path
          d="M12 2.5l2.9 6.1 6.6.9-4.8 4.7 1.2 6.6L12 17.7l-5.9 3.1 1.2-6.6L2.5 9.5l6.6-.9L12 2.5z"
          fill={on ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  )
}
