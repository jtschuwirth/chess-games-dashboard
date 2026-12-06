'use client'

import { useState } from 'react'
import Chip from '@/components/Chip'
import ColorDot from '@/components/ColorDot'
import Panel from '@/components/Section'
import { formatDelta, type EloTally } from '@/lib/rating-change'
import type { OpeningColor } from '@/types/chess'

export interface EloRow {
  key: string
  /** The lines above the branch — the selection and what it sits in — drawn quietly. */
  lead: string[]
  /** The branch and the sub-variation under it, which is what the row is about. */
  names: string[]
  /** The side the line is saved for, as the dot. */
  color?: OpeningColor
  /**
   * A line under this one has a row of its own, so this row is what is left: the games
   * that stopped here and the ones in sub-variations too small to stand alone.
   */
  rest?: boolean
  /** How many of the games reached the line by a move order that is not its own. */
  transposed: number
  /** The moves of the line, for when even the names do not say. */
  moves?: string
  tally: EloTally
  onSelect?: () => void
}

export interface PoolChoice {
  key: string
  label: string
  onPick: () => void
}

const SHOWN = 12

function tone(net: number): string {
  if (net > 0) return 'text-emerald-400'
  if (net < 0) return 'text-red-400'
  return 'text-zinc-400'
}

/**
 * Where the rating went, one level inside each branch: the number to prioritise by.
 *
 * A score of 45% in one line and 52% in another says which is worse and not what it
 * cost — a line you play twice a month at 40% bleeds less than one you play daily at
 * 48%. The sum of what each game did to your rating is that cost, so the list is sorted
 * by it, worst first.
 *
 * **As deep as the games allow, and no deeper.** Each line is a row once it holds five
 * games; a sub-variation with fewer is folded into the line above it. So a move order
 * you play every week is named on its own, and a one-off is not a row of its own —
 * the full chain to every leaf was a list of one-game rows, and a fixed two levels hid
 * a −57 move order inside a branch reading −3.
 *
 * **A game is placed by the line it ended in, not by the move order that got it
 * there**, so transpositions into one sub-variation are one row, with how many arrived
 * that way said underneath.
 *
 * Only inside one pool, because a rating only adds up inside its own — the panel says so
 * and offers the presses that get there rather than a sum that would mean nothing.
 */
export default function EloPanel({
  pool,
  total,
  rows,
  note,
  sites,
  classes,
}: {
  /** "Chess.com rapid", or null when the slice spans more than one pool. */
  pool: string | null
  total: EloTally | null
  rows: EloRow[]
  /** A line about the games the sum could not count, when there are any. */
  note?: string | null
  /** The presses that narrow to one site, when the slice spans several. */
  sites: PoolChoice[]
  /** The presses that narrow to one class, when the slice spans several. */
  classes: PoolChoice[]
}) {
  const [all, setAll] = useState(false)

  if (!pool || !total) {
    return (
      <Panel id="elo" title="Rating by sub-variation" meta="one site and one time class">
        <div className="flex flex-col gap-2 text-xs text-zinc-500">
          <p>A rating only adds up inside its own pool.</p>
          {sites.length > 1 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="w-14 text-zinc-600">Site</span>
              {sites.map(choice => (
                <Chip key={choice.key} active={false} onClick={choice.onPick}>
                  {choice.label}
                </Chip>
              ))}
            </div>
          )}
          {classes.length > 1 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="w-14 text-zinc-600">Class</span>
              {classes.map(choice => (
                <Chip key={choice.key} active={false} onClick={choice.onPick}>
                  {choice.label}
                </Chip>
              ))}
            </div>
          )}
        </div>
      </Panel>
    )
  }

  const counted = rows.filter(row => row.tally.counted > 0)
  const widest = Math.max(1, ...counted.map(row => Math.abs(row.tally.net)))
  const shown = all ? counted : counted.slice(0, SHOWN)

  return (
    <Panel
      id="elo"
      title="Rating by sub-variation"
      meta={
        <>
          {pool} ·{' '}
          <span className={`font-semibold tabular-nums ${tone(total.net)}`}>
            {formatDelta(total.net)}
          </span>{' '}
          over {total.counted} game{total.counted === 1 ? '' : 's'}
        </>
      }
    >
      {counted.length === 0 ? (
        <p className="text-xs text-zinc-500">No game here carries a rating change.</p>
      ) : (
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full text-sm tabular-nums min-w-[36rem]">
            <thead>
              <tr className="text-xs uppercase tracking-wide text-zinc-500">
                <th className="text-left font-medium px-5 py-2">Line</th>
                <th className="text-right font-medium px-3 py-2">Games</th>
                <th className="text-right font-medium px-3 py-2" title="Average per game">
                  Per game
                </th>
                <th className="text-right font-medium px-3 py-2">Net</th>
                <th className="px-5 py-2 w-48" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {shown.map(row => {
                const share = (Math.abs(row.tally.net) / widest) * 50
                return (
                  <tr key={row.key} className="hover:bg-zinc-800/60 transition-colors">
                    <td className="px-5 py-2.5 min-w-0">
                      <button
                        onClick={row.onSelect}
                        disabled={!row.onSelect}
                        className="text-left enabled:hover:underline decoration-zinc-600"
                      >
                        {row.color && <ColorDot color={row.color} className="mr-1.5 -mt-px" />}
                        {[...row.lead, ...row.names].map((name, index) => (
                          <span key={index}>
                            {index > 0 && <span className="text-zinc-700"> › </span>}
                            <span className={index < row.lead.length ? 'text-zinc-500' : 'text-zinc-100'}>
                              {name}
                            </span>
                          </span>
                        ))}
                        {row.rest && (
                          <span
                            className="text-zinc-500"
                            title="The sub-variations with rows of their own are counted there; this is the rest"
                          >
                            {' '}· other lines
                          </span>
                        )}
                      </button>
                      <div className="text-[11px] text-zinc-600 mt-0.5 flex gap-2 flex-wrap">
                        {row.moves && <span className="font-mono">{row.moves}</span>}
                        {row.transposed > 0 && (
                          <span
                            className="text-zinc-400"
                            title="Games that reached this line by a move order that is not its own"
                          >
                            → {row.transposed} transposed in
                          </span>
                        )}
                      </div>
                    </td>
                    <td
                      className="px-3 py-2.5 text-right text-zinc-400"
                      title={
                        row.tally.counted < row.tally.games
                          ? `${row.tally.counted} of ${row.tally.games} carry a rating change`
                          : undefined
                      }
                    >
                      {row.tally.counted}
                      {row.tally.counted < row.tally.games && (
                        <span className="text-zinc-600">/{row.tally.games}</span>
                      )}
                    </td>
                    <td className={`px-3 py-2.5 text-right ${tone(row.tally.net)}`}>
                      {(row.tally.net / row.tally.counted).toFixed(1).replace('-', '−')}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-semibold ${tone(row.tally.net)}`}>
                      {formatDelta(row.tally.net)}
                    </td>
                    <td className="px-5 py-2.5">
                      {/* diverging from the middle, so a loss and a gain read as opposites */}
                      <div className="relative h-1.5 rounded-full bg-zinc-800">
                        <div className="absolute inset-y-0 left-1/2 w-px bg-zinc-600" />
                        <div
                          className={`absolute inset-y-0 rounded-full ${
                            row.tally.net < 0 ? 'bg-red-500' : 'bg-emerald-500'
                          }`}
                          style={
                            row.tally.net < 0
                              ? { right: '50%', width: `${share}%` }
                              : { left: '50%', width: `${share}%` }
                          }
                        />
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {(counted.length > SHOWN || note) && (
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="text-zinc-600">{note}</span>
          {counted.length > SHOWN && (
            <button
              onClick={() => setAll(value => !value)}
              className="text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              {all ? 'Show fewer' : `Show all ${counted.length}`}
            </button>
          )}
        </div>
      )}
    </Panel>
  )
}
