'use client'

import { useState } from 'react'
import Chip from '@/components/Chip'
import OpeningRoute from '@/components/OpeningRoute'
import Panel from '@/components/Section'
import { formatDelta, type EloTally } from '@/lib/rating-change'
import type { RouteStep } from '@/lib/opening'

export interface EloRow {
  key: string
  /**
   * How these games got where they ended, drawn the way a game row draws it.
   *
   * The row is the **route**, not the destination. Named by where a line is saved, a
   * game that played 1.e4 c6 2.Nf3 and transposed into `4.Nf3` read as
   * `Caro Kann › Exchange Variation › 4.Nf3` — a move order it never played — and was
   * added up with the games that did. The two are different things to fix, and on the
   * real account the transposed one was nineteen games of twenty.
   */
  route: RouteStep[]
  /** For the games that reached no saved line at all. */
  name?: string
  /** The moves of the line they ended in, for when even the names do not say. */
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
 * Where the rating went, line by line: the number to prioritise by.
 *
 * A score of 45% in one line and 52% in another says which line is worse and not what it
 * cost — a line you play twice a month at 40% bleeds less than one you play daily at
 * 48%. The sum of what each game did to your rating is that cost, in the unit you
 * actually care about, so the list is sorted by it, worst first.
 *
 * **Each game counts once, under the route it took to the last saved line it reached.**
 * Summed over a subtree instead, the Caro-Kann would always top the list for containing
 * everything under it, and the list would say which opening you play most rather than
 * where it goes wrong. And keyed by the destination alone, a transposition would be
 * filed under a move order it never played. The breakdown table below keeps the subtree
 * totals for the other question.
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
      <Panel id="elo" title="Rating by opening" meta="one site and one time class">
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
      title="Rating by opening"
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
                      {row.route.length > 0 ? (
                        row.onSelect ? (
                          <button
                            onClick={row.onSelect}
                            className="text-left hover:underline decoration-zinc-600"
                          >
                            <OpeningRoute steps={row.route} className="text-zinc-100" />
                          </button>
                        ) : (
                          <OpeningRoute steps={row.route} className="text-zinc-100" />
                        )
                      ) : (
                        <span className="text-zinc-400">{row.name}</span>
                      )}
                      {row.moves && (
                        <div className="text-[11px] text-zinc-600 mt-0.5 font-mono">{row.moves}</div>
                      )}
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
