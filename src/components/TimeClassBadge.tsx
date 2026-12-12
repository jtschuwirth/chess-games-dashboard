import { formatTimeControl } from '@/lib/clocks'
import type { TimeClass } from '@/types/chess'

const LABEL: Record<TimeClass, string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  daily: 'Daily',
}

/*
  Drawn rather than set as emoji, the board's lesson about glyphs: a character renders
  differently per font. The shape tells the classes apart, so they share one ink —
  every hue here already means something else.
*/
const ICON: Record<TimeClass, React.ReactNode> = {
  // a bullet, nose to the right
  bullet: <path d="M7 6h8a6 6 0 0 1 0 12H7zM2 6h3.5v12H2z" />,
  // a lightning bolt
  blitz: <path d="M13 2 4 14h6l-1 8 9-12h-6z" />,
  // a stopwatch
  rapid: (
    <>
      <path d="M10 1h4v2h-4z" />
      <path
        fillRule="evenodd"
        d="M12 4a9 9 0 1 1 0 18 9 9 0 0 1 0-18zm0 2a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm-1 2h2v5l3 2-1 1.6-4-2.6z"
      />
    </>
  ),
  // an hourglass
  classical: <path d="M5 2h14v2h-1.5c0 4-3.5 5.5-3.5 8s3.5 4 3.5 8H19v2H5v-2h1.5c0-4 3.5-5.5 3.5-8S6.5 8 6.5 4H5z" />,
  // a sun: a move a day
  daily: (
    <>
      <circle cx="12" cy="12" r="4.5" />
      <path d="M11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4zM4.2 5.6l1.4-1.4 2.8 2.8-1.4 1.4zM15.6 17l1.4-1.4 2.8 2.8-1.4 1.4zM4.2 18.4l2.8-2.8 1.4 1.4-2.8 2.8zM15.6 7l2.8-2.8 1.4 1.4-2.8 2.8z" />
    </>
  ),
}

/** A board, two by two: the mark of a game played over the board rather than online. */
const BOARD = (
  <path
    fillRule="evenodd"
    d="M3 3h18v18H3zM5 5v7h7V5zM12 12v7h7v-7z"
  />
)

/**
 * A game's clock read at a glance: the class as an icon and a word, and the control under
 * it. A game played over the board says so beside the class — `Classical · OTB` with a
 * board beside the hourglass — since in a list of online games those are the ones you
 * look for.
 */
export default function TimeClassBadge({
  timeClass,
  timeControl,
  otb = false,
}: {
  timeClass: TimeClass
  timeControl: string
  otb?: boolean
}) {
  const control = timeControl ? formatTimeControl(timeControl) : ''
  const label = `${LABEL[timeClass]}${otb ? ' · OTB' : ''}`
  return (
    <div className="flex flex-col items-start sm:items-center gap-0.5 sm:w-24" title={`${label}${control ? ` · ${control}` : ''}`}>
      <span className="flex items-center gap-1.5">
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-zinc-300" aria-hidden>
          {ICON[timeClass]}
        </svg>
        {otb && (
          <svg viewBox="0 0 24 24" className="w-4 h-4 fill-zinc-300" aria-hidden>
            {BOARD}
          </svg>
        )}
      </span>
      <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-300 whitespace-nowrap">
        {label}
      </span>
      {control && <span className="text-xs font-mono text-zinc-500 tabular-nums">{control}</span>}
    </div>
  )
}
