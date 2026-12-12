const PATHS = {
  start: 'M6 5v14M18 5l-9 7 9 7z',
  back: 'M16 5l-9 7 9 7z',
  forward: 'M8 5l9 7-9 7z',
  end: 'M18 5v14M6 5l9 7-9 7z',
  flip: 'M8 20V5M4 9l4-4 4 4M16 4v15M12 15l4 4 4-4',
}

/**
 * The controls under a board, drawn rather than set as ⏮ ◀ ▶: a phone renders those as
 * colour emoji, so the row read as five different buttons.
 */
export default function StepIcon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-4 h-4 mx-auto"
      fill={name === 'flip' ? 'none' : 'currentColor'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
