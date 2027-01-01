'use client'

import Link from 'next/link'
import Panel from '@/components/Section'
import ColorDot from '@/components/ColorDot'
import { LINK } from '@/components/ui'
import { formatMoves } from '@/lib/opening'
import { linesLinkedTo, repertoireHref, type BookLink } from '@/lib/repertoire'
import { useRepertoire } from '@/lib/use-repertoire'
import type { OpeningLine } from '@/types/chess'

/**
 * The way back into the repertoire from what a line in it points at. An opening is also
 * found by its own position, so one you have prepared shows without being linked by hand.
 */
export default function RepertoireLinks({
  userId,
  field,
  id,
  opening,
}: {
  userId: string
  field: BookLink
  id: string
  opening?: OpeningLine
}) {
  const repertoire = useRepertoire(userId)
  if (!repertoire) return null

  const found = (['white', 'black'] as const).flatMap(color => {
    const own = opening && (opening.color === 'any' || opening.color === color) ? opening.keys : []
    return linesLinkedTo(repertoire[color], field, id, own).map(line => ({ color, line }))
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
