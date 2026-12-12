'use client'

import { useState } from 'react'
import { ENGINE_DEPTH } from '@/lib/analysis'
import { lineTokens, playMove, sanFromUci } from '@/lib/board'
import { analyzePosition } from '@/lib/engine'
import { formatEval, fromMover, refutationStep, type RefutationMove } from '@/lib/review'
import type { Color } from '@/types/chess'

/**
 * What they play against the move you played, a press at a time.
 *
 * The first press is their reply and nothing else, because that is usually the whole of
 * it; each press after that walks a pair — your best answer and what they do about it.
 * A search per ply rather than one search's principal variation, for the depth rule
 * every number here is read under. Nothing is stored: it is a study aid, and losing it
 * when the card closes is right. One component, so the game view and the write-up form
 * walk it alike.
 */
export default function RefutationWalk({
  ply,
  fenAfter,
  color,
}: {
  /** The ply of the move being answered. */
  ply: number
  /** The position your move left. */
  fenAfter: string
  /** Your colour, so the evaluations read from White's side either way. */
  color: Color
}) {
  const [shown, setShown] = useState<RefutationMove[]>([])
  const [walking, setWalking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function walk() {
    if (walking) return
    let fen = shown.length > 0 ? shown[shown.length - 1].after : fenAfter
    // their move answers yours, and whose it is alternates from there
    let yours = shown.length > 0 ? !shown[shown.length - 1].yours : false

    setWalking(true)
    setError(null)
    try {
      const found: RefutationMove[] = []
      for (let step = 0; step < refutationStep(shown.length); step++) {
        const evaluation = await analyzePosition(fen, ENGINE_DEPTH)
        const played = playMove(fen, sanFromUci(fen, evaluation.bestMoveUci) ?? '')
        // a position with no legal move is the end of the line rather than an error
        if (!played) break
        found.push({ san: played.san, before: fen, after: played.fen, cp: fromMover(evaluation.cp, yours), yours })
        fen = played.fen
        yours = !yours
      }
      if (found.length > 0) setShown(prev => [...prev, ...found])
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The engine did not answer.')
    } finally {
      setWalking(false)
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      {shown.length > 0 && (
        <div className="flex gap-x-3 gap-y-1 flex-wrap text-xs font-mono">
          {lineTokens(ply + 1, shown.map(answer => answer.san)).map((token, at) => (
            <span key={at} className="inline-flex items-baseline gap-1">
              {token.prefix && <span className="text-zinc-600">{token.prefix}</span>}
              <span className={shown[at].yours ? 'text-zinc-400' : 'text-zinc-100'}>{token.san}</span>
              <span className="text-zinc-500">{formatEval(shown[at].cp, color)}</span>
            </span>
          ))}
        </div>
      )}
      <div className="flex items-center gap-3 flex-wrap text-xs">
        <button
          type="button"
          onClick={walk}
          disabled={walking}
          title={
            shown.length === 0
              ? `What they play against it, at depth ${ENGINE_DEPTH}`
              : `Your best answer and what they do about it, at depth ${ENGINE_DEPTH}`
          }
          className="text-violet-300 hover:text-violet-100 transition-colors disabled:opacity-40"
        >
          {walking ? 'asking the engine…' : shown.length === 0 ? 'what do they play?' : 'and then?'}
        </button>
        {shown.length > 0 && (
          <button
            type="button"
            onClick={() => setShown([])}
            className="text-zinc-600 hover:text-zinc-300 transition-colors"
          >
            hide it again
          </button>
        )}
        {error && <span className="text-red-400">{error}</span>}
      </div>
    </div>
  )
}
