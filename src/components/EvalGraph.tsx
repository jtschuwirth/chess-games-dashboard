'use client'

import { useMemo } from 'react'
import Info from '@/components/ui/Info'
import { ACCURACY_CAP } from '@/lib/accuracy'
import { STANDING_LABEL, standingOf } from '@/lib/bands'
import { plyLabel } from '@/lib/board'
import { formatEval, isFault } from '@/lib/review'
import { ARC_LABEL, TEXTURE_LABEL, boardWord, decidedPhrase, tellingOf } from '@/lib/shape'
import type { GameRecord } from '@/types/chess'

/**
 * The game as a line, and what that line is called. It sits above the move list, so the
 * two are one way of moving through the game.
 *
 * Drawn from White's side, like every other evaluation on this page and like every chess
 * site. The words under it are band names, which are true from either end of the board.
 */
export default function EvalGraph({
  game,
  ply,
  onPickPly,
}: {
  game: GameRecord
  /** The half-move on the board, or -1 when it is off the game. */
  ply: number
  onPickPly: (ply: number) => void
}) {
  const telling = useMemo(() => tellingOf(game), [game])
  const decided = useMemo(() => (telling ? decidedPhrase(telling) : null), [telling])

  if (!telling) return null

  // the stored series is in your frame; the graph is in White's, so Black's is flipped
  const points = telling.shape.points.map(cp => (game.color === 'white' ? cp : -cp))
  const last = Math.max(1, points.length - 1)

  const x = (index: number) => (index / last) * 100
  const y = (cp: number) => 50 - (cp / ACCURACY_CAP) * 50

  const line = points
    .map((cp, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(2)},${y(cp).toFixed(2)}`)
    .join(' ')

  const moves = game.analysis?.moves ?? []

  /**
   * The engine's marks, placed on the line itself.
   *
   * Two points per move of yours, so move `i` lands at index `i * 2 + 1` — the position
   * *after* it, which is where the drop is. They are absolutely positioned HTML rather
   * than SVG circles: the chart is drawn with `preserveAspectRatio="none"`, so a circle
   * in its coordinates comes out an ellipse at whatever width the panel happens to be.
   */
  const faults = moves
    .map((move, index) => ({ move, index }))
    .filter(entry => isFault(entry.move.tag))
    .map(entry => ({
      move: entry.move,
      // held a hair off each edge: a mark on the last move of the game is centred on the
      // chart's own border, and half a dot outside it reads as a rendering fault
      left: Math.min(99, Math.max(1, x(entry.index * 2 + 1))),
      top: y(game.color === 'white' ? entry.move.cpAfter : -entry.move.cpAfter),
    }))

  // two readings per move of yours: the position before it, then the one after
  const own = moves.findIndex(move => move.ply === ply)
  const reply = moves.findIndex(move => move.ply === ply + 1)
  const at = own >= 0 ? own * 2 + 1 : reply >= 0 ? reply * 2 : null

  const peak = STANDING_LABEL[standingOf(telling.shape.peak)]
  const trough = STANDING_LABEL[standingOf(telling.shape.trough)]
  const said = decided ? `You ${decided}` : `You ${ARC_LABEL[telling.arc]}`

  return (
    <div>
      <div className="relative h-[92px] bg-inset">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="w-full h-full block"
          role="img"
          aria-label={`The evaluation through the game: ${telling.name}`}
        >
          {/* White's share from the bottom, like the bar beside the board */}
          <path d={`${line} L100,100 L0,100 Z`} className="fill-board-light" />
          <line
            x1="0"
            y1="50"
            x2="100"
            y2="50"
            className="stroke-ink-3"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
          {at !== null && (
            <line
              x1={x(at)}
              y1="0"
              x2={x(at)}
              y2="100"
              className="stroke-you"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        {/* over the chart rather than in it: the chart is stretched, and a circle would be too */}
        {faults.map(fault => (
          <button
            key={fault.move.ply}
            type="button"
            onClick={() => onPickPly(fault.move.ply)}
            title={`${plyLabel(fault.move.ply, fault.move.san)} ${fault.move.tag} ${formatEval(
              fault.move.cpBefore,
              game.color,
            )} to ${formatEval(fault.move.cpAfter, game.color)}`}
            aria-label={`${plyLabel(fault.move.ply, fault.move.san)}, ${
              fault.move.tag === '??' ? 'blunder' : fault.move.tag === '?' ? 'mistake' : 'inaccuracy'
            }`}
            style={{ left: `${fault.left}%`, top: `${Math.min(94, Math.max(6, fault.top))}%` }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 w-[11px] h-[11px] rounded-full border-2 border-surface transition-transform hover:scale-150 ${
              fault.move.tag === '??' ? 'bg-loss' : 'bg-mistake'
            }`}
          />
        ))}
      </div>
      <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-line text-sm text-ink-3">
        <span className="min-w-0">{said}</span>
        <span className="shrink-0 flex items-center">
          <span className="first-letter:uppercase">{telling.name}</span>
          <Info label="How this game is read">
            <p>
              Best you stood: {peak}. Worst: {trough}. The lead {TEXTURE_LABEL[telling.texture]}.
              {telling.offBoard && ` The board was sending the point ${boardWord(telling.shape.end, game.color)}.`}
            </p>
            <p className="mt-3">
              The light side is White&apos;s share, whichever colour you played. The dots are your marked
              moves.
            </p>
          </Info>
        </span>
      </div>
    </div>
  )
}
