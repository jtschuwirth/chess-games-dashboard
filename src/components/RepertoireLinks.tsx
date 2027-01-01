'use client'

import Link from 'next/link'
import Panel from '@/components/Section'
import ColorDot from '@/components/ColorDot'
import { LINK } from '@/components/ui'
import { formatMoves } from '@/lib/opening'
import { isFor, linesTo, repertoireHref, type BookLink } from '@/lib/repertoire'
import { useRepertoire } from '@/lib/use-repertoire'
import type { OpeningLine } from '@/types/chess'

/**
 * The way back into the repertoire: to the positions linked to a pattern or a player, and to
 * the ones a saved opening is, which are found by the position and never linked by hand.
 */
export default function RepertoireLinks({
  userId,
  link,
  openings = [],
}: {
  userId: string
  link?: { field: BookLink; id: string }
  openings?: OpeningLine[]
}) {
  const repertoire = useRepertoire(userId)
  if (!repertoire) return null

  const found = (['white', 'black'] as const).flatMap(color => {
    const own = new Set(openings.filter(opening => isFor(opening, color)).flatMap(opening => opening.keys))
    return linesTo(
      repertoire[color],
      (key, position) => own.has(key) || Boolean(link && position[link.field]?.includes(link.id)),
    ).map(line => ({ color, line }))
  })
  if (found.length === 0) return null

  return (
    <Panel title="In your repertoire" flush>
      <div className="divide-y divide-line">
        {found.map(({ color, line }) => (
          <div key={`${color} ${line.join()}`} className="flex items-baseline gap-2.5 px-4 nav:px-5 py-3 text-sm">
            <ColorDot color={color} size="w-2.5 h-2.5" />
            <Link href={repertoireHref(color, line)} className={`${LINK} break-words min-w-0`}>
              {formatMoves(line)}
            </Link>
          </div>
        ))}
      </div>
    </Panel>
  )
}
