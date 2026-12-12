'use client'

import { useEffect, useMemo, useRef } from 'react'
import Board from '@/components/Board'
import DrillReview from '@/components/DrillReview'
import { replayGame } from '@/lib/board'
import { formatEval, markColor } from '@/lib/review'
import type { MistakeRow } from '@/lib/mistakes'
import type { TagGroup } from '@/lib/tags'
import type { GameReview } from '@/types/chess'

/**
 * One marked move's write-up, edited from the list it is in.
 *
 * Opening the game to fix a sentence is a page change for a line of text, so the row's
 * ✎ opens this instead: the position before the move, and the drill's own write-up form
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
  const dialog = useRef<HTMLDialogElement>(null)
  // the dialog follows `row`: a DOM call to keep in step, not state to set
  useEffect(() => {
    const node = dialog.current
    if (!node) return
    if (row && !node.open) node.showModal()
    if (!row && node.open) node.close()
  }, [row])

  const moves = row?.game.moves
  const ply = row?.ply
  const fen = useMemo(
    () => (moves && ply !== undefined ? replayGame(moves).fens[ply] : null),
    [moves, ply],
  )

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) event.currentTarget.close()
      }}
      className="m-auto w-[min(40rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] rounded-2xl border border-zinc-800 bg-zinc-900 p-0 text-zinc-100 backdrop:bg-black/60"
    >
      {row && fen && (
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[15px] font-semibold font-mono">
              {row.moveNumber}
              {row.game.color === 'white' ? '.' : '…'} {row.san}
              <span className={markColor(row.tag)}>{row.tag}</span>
              <span className="ml-3 text-sm font-normal text-zinc-500">
                {formatEval(row.cpBefore, row.game.color)} → {formatEval(row.cpAfter, row.game.color)}
              </span>
            </h2>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              aria-label="Close"
              className="text-zinc-500 hover:text-zinc-100 transition-colors"
            >
              ✕
            </button>
          </div>

          <div className="w-full max-w-[min(100%,24rem)] mx-auto flex flex-col gap-1">
            <Board fen={fen} orientation={row.game.color} />
            <p className="text-xs text-zinc-500 text-center">
              The position before you played it · vs {row.game.opponent}
            </p>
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
    </dialog>
  )
}
