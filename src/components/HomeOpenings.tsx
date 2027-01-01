'use client'

import Link from 'next/link'
import Button from '@/components/Button'
import ColorDot from '@/components/ColorDot'
import OpeningRoute from '@/components/OpeningRoute'
import Panel from '@/components/Section'
import { LINK } from '@/components/ui'
import { Result } from '@/components/ui/Figures'
import Tag from '@/components/ui/Tag'
import { formatDate } from '@/lib/days'
import { withFrom } from '@/lib/nav'
import { formatMoves, type RouteStep } from '@/lib/opening'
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
  routeOf,
}: {
  exits: ReturnType<typeof recentExits>
  /** The saved lines a game went through, the deepest last. */
  routeOf: (game: GameRecord) => RouteStep[]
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
        {exits.slice(0, SHOWN).map(({ color, exit, line, ply, games: left }) => {
          const played = formatMoves(line.slice(-1), line.length - 1)
          const last = left[0]
          const route = routeOf(last)
          return (
            <li key={`${color} ${line.join()}`} className="flex items-center gap-3 px-4 nav:px-5 py-3">
              <Result result={last.result} />
              {/* the tag and the date drop under the opening where there is no room beside it */}
              <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <div className="grow basis-52 min-w-0">
                  <div className="font-semibold text-ink truncate">
                    {last.opponent} <span className="text-sm font-normal text-ink-3">{last.opponentRating}</span>
                  </div>
                  <div className="text-sm text-ink-3 break-words">
                    <ColorDot color={color} className="mr-1.5 -mt-px" />
                    {route.length > 0 ? (
                      <OpeningRoute steps={route} dot={false} className="" />
                    ) : (
                      (last.openingName ?? 'Unknown opening')
                    )}
                  </div>
                </div>
                <Tag tone={exit === 'you' ? 'warn' : 'neutral'}>
                  {exit === 'you' ? `Wrong move, ${played}` : `No answer to ${played}`}
                </Tag>
                <span className="text-sm text-ink-3 nav:w-[84px] nav:text-right max-nav:flex max-nav:gap-2">
                  {left.length > 1 && <span className="block text-ink-2">{left.length} games</span>}
                  {formatDate(last.playedAt)}
                </span>
              </div>
              {/* each goes where it is dealt with: your move is reviewed in its game, theirs answered in the book */}
              <Button
                kind="default"
                href={exit === 'you' ? withFrom(`/games/${last.id}?ply=${ply}`, '/') : repertoireHref(color, line)}
                aria-label={`${exit === 'you' ? 'Review' : 'Answer'} ${played} against ${last.opponent}`}
              >
                {exit === 'you' ? 'Review' : 'Answer'}
              </Button>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}
