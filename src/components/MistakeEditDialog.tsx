'use client'

import { useMemo } from 'react'
import Board from '@/components/Board'
import DrillReview from '@/components/DrillReview'
import { replayGame } from '@/lib/board'
import { formatEval } from '@/lib/review'
import type { MistakeRow } from '@/lib/mistakes'
import type { TagGroup } from '@/lib/tags'
import type { GameReview } from '@/types/chess'
import Modal from '@/components/Modal'

/**
 * One marked move's write-up, edited from the list it is in.
 *
 * Opening the game to fix a sentence is a page change for a line of text, so the row's
 * write-up button opens this instead: the position before the move, and the drill's own write-up form
 * for that move — the same form, so an entry written here and one written in a drill are
 * the same entry. A native `<dialog>`, so Escape, the backdrop and focus are the browser's.
 */
export default function MistakeEditDialog({
  userId,
  row,
  tagGroups,
  patternTags,
  onClose,
  onReviewed,
}: {
  userId: string
  /** The move being edited, or null when the dialog is shut. */
  row: MistakeRow | null
  tagGroups: TagGroup[]
  patternTags: string[]
  onClose: () => void
  onReviewed: (gameId: string, review: GameReview | null) => void
}) {
  const moves = row?.game.moves
  const ply = row?.ply
  const fen = useMemo(
    () => (moves && ply !== undefined ? replayGame(moves).fens[ply] : null),
    [moves, ply],
  )

  return (
    <Modal
      open={row !== null}
      onClose={onClose}
      width="40rem"
      title={row ? `${row.moveNumber}${row.game.color === 'white' ? '.' : '...'}${row.san}${row.tag}` : undefined}
    >
      {row && fen && (
        <div className="flex flex-col gap-4 p-5">
          <p className="text-sm">
            {formatEval(row.cpBefore, row.game.color)} <span className="text-ink-3">to</span>{' '}
            {formatEval(row.cpAfter, row.game.color)}, against {row.game.opponent}. The board shows the position before
            the move.
          </p>

          <div className="w-full max-w-[min(100%,24rem)] mx-auto flex flex-col gap-1">
            <Board fen={fen} orientation={row.game.color} />
          </div>

          <DrillReview
            key={`${row.game.id}:${row.ply}`}
            userId={userId}
            gameId={row.game.id}
            ply={row.ply}
            san={row.san}
            moveNumber={row.moveNumber}
            fen={fen}
            cpBefore={row.cpBefore}
            cpAfter={row.cpAfter}
            review={row.game.review ?? null}
            tagGroups={tagGroups}
            patternTags={patternTags}
            startOpen
            color={row.game.color}
            analysis={row.game.analysis}
            onChange={review => onReviewed(row.game.id, review)}
          />
        </div>
      )}
    </Modal>
  )
}
