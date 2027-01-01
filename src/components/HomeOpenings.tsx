'use client'

import Link from 'next/link'
import Button from '@/components/Button'
import ColorDot from '@/components/ColorDot'
import Panel from '@/components/Section'
import { LINK } from '@/components/ui'
import { Result } from '@/components/ui/Figures'
import Tag from '@/components/ui/Tag'
import { formatDate } from '@/lib/days'
import { withFrom } from '@/lib/nav'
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
  namesOf,
}: {
  exits: ReturnType<typeof recentExits>
  /** The saved lines a game went through, the deepest last. */
  namesOf: (game: GameRecord) => string[]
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
          const names = namesOf(last)
          const name = names.at(-1) ?? 'Unknown opening'
          return (
            <li key={`${color} ${line.join()}`} className="flex items-center gap-3 px-4 nav:px-5 py-3">
              <Result result={last.result} />
              {/* the tag drops under the name where there is no room beside it */}
              <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <div className="grow basis-52 min-w-0">
                  <div className="font-semibold text-ink truncate">
                    <ColorDot color={color} className="mr-1.5 -mt-px" />
                    {name}
                  </div>
                  <div className="text-sm text-ink-3 truncate">
                    {[
                      // a name like "with 6.e6" says little without the opening it is in
                      names[0] !== name && names[0],
                      left.length > 1 ? `${left.length} games, last on ${formatDate(last.playedAt)}` : formatDate(last.playedAt),
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </div>
                </div>
                <Tag tone={exit === 'you' ? 'warn' : 'neutral'}>
                  {exit === 'you' ? `Wrong move, ${played}` : `No answer to ${played}`}
                </Tag>
              </div>
              {/* each goes where it is dealt with: your move is reviewed in its game, theirs answered in the book */}
              <Button
                kind="default"
                href={exit === 'you' ? withFrom(`/games/${last.id}?ply=${ply}`, '/') : repertoireHref(color, line)}
                aria-label={`${exit === 'you' ? 'Review' : 'Answer'} ${name}, ${played}`}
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
