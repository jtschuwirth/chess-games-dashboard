/** Every icon in the app, as 24px stroke paths: a glyph or an emoji renders differently per device. */
const PATHS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  chart: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  list: 'M4 5h16M4 12h16M4 19h16',
  more: 'M5 11.3a.7.7 0 100 1.4.7.7 0 000-1.4zM12 11.3a.7.7 0 100 1.4.7.7 0 000-1.4zM19 11.3a.7.7 0 100 1.4.7.7 0 000-1.4z',
  menu: 'M4 7h16M4 12h16M4 17h16',
  warning: 'M12 4l9 16H3zM12 10v4M12 17v.5',
  target: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 9a3 3 0 100 6 3 3 0 000-6z',
  puzzle: 'M4 8h5a2.2 2.2 0 114 0h5v5a2.2 2.2 0 110 4v3H4z',
  sheet: 'M6 3h9l4 4v14H6zM9 12h7M9 16h5',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 15l2.5 2 4-4',
  book: 'M12 6c-2-1.6-5-2-8-2v14c3 0 6 .4 8 2 2-1.6 5-2 8-2V4c-3 0-6 .4-8 2zM12 6v14',
  study: 'M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11',
  people: 'M9 5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM3 20c0-3.5 2.5-5.5 6-5.5s6 2 6 5.5M16 5.5a3.2 3.2 0 010 6M18 15c2 .8 3 2.5 3 5',
  crown: 'M4 18h16M5 15L3.5 7l5 3.5L12 5l3.5 5.5 5-3.5L19 15z',
  clock: 'M12 7v5l3 2M12 4a8 8 0 100 16 8 8 0 000-16z',
  sync: 'M19 8a8 8 0 00-14 1M5 5v4h4M5 16a8 8 0 0014-1M19 19v-4h-4',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  search: 'M11 5a6 6 0 100 12 6 6 0 000-12zM16 16l4 4',
  info: 'M12 11v5M12 8v.01M12 4a8 8 0 100 16 8 8 0 000-16z',
  import: 'M12 4v11M8 11l4 4 4-4M4 19h16',
  external: 'M9 5H5v14h14v-4M13 5h6v6M19 5l-9 9',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7',
  edit: 'M4 20h4L19 9l-4-4L4 16z',
  trash: 'M5 7h14M10 4h4M7 7l1 13h8l1-13',
  down: 'M6 9l6 6 6-6',
  up: 'M6 15l6-6 6 6',
  right: 'M9 6l6 6-6 6',
  star: 'M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9L6.7 20l1.1-6L3.4 9.8l6-.8z',
  play: 'M8 5l11 7-11 7z',
  start: 'M6 5v14M18 5l-9 7 9 7z',
  back: 'M16 5l-9 7 9 7z',
  forward: 'M8 5l9 7-9 7z',
  end: 'M18 5v14M6 5l9 7-9 7z',
  flip: 'M8 20V5M4 9l4-4 4 4M16 4v15M12 15l4 4 4-4',
} as const

export type IconName = keyof typeof PATHS

const FILLED = new Set<IconName>(['play', 'start', 'back', 'forward', 'end'])

export default function Icon({
  name,
  size = 'w-4 h-4',
  filled = FILLED.has(name),
  className = '',
}: {
  name: IconName
  size?: string
  filled?: boolean
  className?: string
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${size} shrink-0 ${className}`}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
