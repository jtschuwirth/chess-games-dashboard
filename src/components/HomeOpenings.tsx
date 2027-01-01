'use client'

import Link from 'next/link'
import Button from '@/components/Button'
import ColorDot from '@/components/ColorDot'
import Panel from '@/components/Section'
import { LINK } from '@/components/ui'
import { formatDate } from '@/lib/days'
import { formatMoves } from '@/lib/opening'
import { repertoireHref, type recentExits } from '@/lib/repertoire'
import type { GameRecord } from '@/types/chess'

const SHOWN = 5

/**
 * Where your recent games left the repertoire: a move of theirs with no answer saved, or one
 * of yours that is not what you had prepared. The prepared move itself is not named, so the
 * position can be tried before it is read.
 */
export default function HomeOpenings({
  exits,
  nameOf,
}: {
  exits: ReturnType<typeof recentExits>
  /** The opening a game was, for the line under its move. */
  nameOf: (game: GameRecord) => string | null | undefined
}) {
  return (
    <Panel
      flush
      title="Openings to review"
      meta={`${exits.length} in 3 months`}
      actions={
        <Link href="/openings/repertoire" className={LINK}>
          Repertoire
        </Link>
      }
    >
      <ul className="divide-y divide-line">
        {exits.slice(0, SHOWN).map(({ color, exit, line, games: left }) => {
          const before = line.slice(0, -1)
          const played = formatMoves(line.slice(-1), before.length)
          const name = nameOf(left[0])
          return (
            <li key={`${color} ${line.join()}`} className="flex items-center gap-3 px-4 nav:px-5 py-3">
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-ink">
                  {exit === 'them' ? `No answer to ${played}` : `You played ${played}, not what you prepared`}
                </div>
                <div className="text-sm text-ink-3 break-words">
                  <ColorDot color={color} className="mr-1.5" />
                  {name && `${name}, `}
                  {formatMoves(before)}
                </div>
              </div>
              <span className="text-sm text-ink-3 text-right max-nav:hidden">
                {left.length > 1 && <span className="block text-ink-2">{left.length} games</span>}
                {formatDate(left[0].playedAt)}
              </span>
              {/* your own slip opens on the position it was played in, theirs on the move to answer */}
              <Button
                kind="default"
                href={repertoireHref(color, exit === 'you' ? before : line)}
                aria-label={`Review ${played}`}
              >
                Review
              </Button>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}
