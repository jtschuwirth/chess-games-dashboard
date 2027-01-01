'use client'

import { Fragment, useState } from 'react'
import Button from '@/components/Button'
import ColorDot from '@/components/ColorDot'
import Panel from '@/components/Section'
import { Delta, ResultBar } from '@/components/ui/Figures'
import Icon from '@/components/ui/Icon'
import Info from '@/components/ui/Info'
import Segmented from '@/components/ui/Segmented'
import type { EloTally } from '@/lib/rating-change'
import { exitShare, type BookExit, type BookTally } from '@/lib/repertoire'
import type { StatBlock } from '@/lib/stats'
import type { OpeningColor } from '@/types/chess'

/** What the columns say: results counted, results as shares, or how far the repertoire went. */
export type TableShow = 'count' | 'percent' | 'book'

export interface OpeningRow {
  key: string
  name: string
  color?: OpeningColor
  note?: string
  stats: StatBlock
  /** Average move the analysed games were decided on, the clock's own aside. */
  decidedAt: number | null
  tally: EloTally
  /** How its games went against your repertoire. */
  book: BookTally
  /** The saved lines under this one, worked out when it is unfolded. */
  children?: () => OpeningRow[]
  onSelect?: () => void
}

/**
 * How each opening has gone, and what it did to your rating. A row unfolds the lines saved
 * under it; its name narrows the whole dashboard to it.
 */
export default function OpeningTable({
  title,
  rows,
  up,
  rated,
  prepared = false,
  initial = 'count',
}: {
  title: string
  rows: OpeningRow[]
  /** Climbs back out of the line that is picked. */
  up?: { label: string; onSelect: () => void }
  /** Whether the slice is one site and one class, which is when a rating adds up. */
  rated: boolean
  /** Whether any of the games entered the repertoire, which is when it can be shown. */
  prepared?: boolean
  initial?: TableShow
}) {
  const [picked, setShow] = useState<TableShow>(initial)
  const show = prepared || picked !== 'book' ? picked : 'count'
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const percent = show === 'percent'

  function draw(row: OpeningRow, depth: number, trail: string): React.ReactNode {
    const id = `${trail}/${row.key}`
    const unfolded = open.has(id)
    const { stats, book } = row
    const exit = (which: BookExit, className: string) => (
      <td className={`r ${className}`} title={`${book.exits[which]} of ${book.games} games`}>
        {book.games > 0 && `${exitShare(book, which)}%`}
      </td>
    )
    return (
      <Fragment key={id}>
        <tr>
          <th scope="row">
            <div className="flex items-center" style={{ paddingLeft: `${depth * 22}px` }}>
              {row.children ? (
                <button
                  type="button"
                  aria-expanded={unfolded}
                  aria-label={`${unfolded ? 'Close' : 'Open'} the lines under ${row.name}`}
                  onClick={() =>
                    setOpen(current => {
                      const next = new Set(current)
                      if (!next.delete(id)) next.add(id)
                      return next
                    })
                  }
                  className="w-6 h-8 -ml-1 inline-flex items-center justify-center shrink-0 rounded-tag text-ink-3 hover:text-ink"
                >
                  <Icon name={unfolded ? 'down' : 'right'} size="w-3.5 h-3.5" />
                </button>
              ) : (
                <span className="w-5 shrink-0" />
              )}
              <div className="min-w-0">
                {row.onSelect ? (
                  <button type="button" onClick={row.onSelect} className="text-left hover:underline">
                    {row.color && <ColorDot color={row.color} size="w-2.5 h-2.5" className="mr-[7px] -mt-px" />}
                    {row.name}
                  </button>
                ) : (
                  <span className="text-ink-2">{row.name}</span>
                )}
                {row.note && <span className="block text-xs font-normal text-ink-3">{row.note}</span>}
              </div>
            </div>
          </th>
          <td className={`r font-semibold text-ink ${show === 'book' ? 'hide-m' : ''}`}>{stats.total}</td>
          {show === 'book' ? (
            <>
              <td className="r">{book.games}</td>
              <td className="r font-semibold text-ink">{book.average}</td>
              {exit('you', book.exits.you > 0 ? 'text-mistake' : '')}
              {exit('them', 'hide-m')}
              {exit('ended', 'hide-m')}
            </>
          ) : (
            <>
              <td className="r hide-m text-win">{percent ? `${stats.winPct}%` : stats.wins}</td>
              <td className="r hide-m">{percent ? `${stats.drawPct}%` : stats.draws}</td>
              <td className="r hide-m text-loss">{percent ? `${stats.lossPct}%` : stats.losses}</td>
              <td className="hide-m">
                <ResultBar wins={stats.wins} draws={stats.draws} losses={stats.losses} />
              </td>
              <td className="r font-semibold text-ink">{stats.total > 0 && `${stats.score}%`}</td>
              <td className="r hide-m whitespace-nowrap">
                {row.decidedAt !== null && (
                  <>
                    <span className="text-ink-3">move</span> {row.decidedAt}
                  </>
                )}
              </td>
              {rated && (
                <td
                  className="r"
                  title={row.tally.counted < row.tally.games ? `${row.tally.counted} of ${row.tally.games} games carry a rating change` : undefined}
                >
                  {row.tally.counted > 0 && <Delta value={Math.round(row.tally.net * 100) / 100} />}
                </td>
              )}
            </>
          )}
        </tr>
        {unfolded && row.children?.().map(child => draw(child, depth + 1, id))}
      </Fragment>
    )
  }

  return (
    <Panel
      flush
      title={
        <>
          {title}
          <Info label="How games are counted">
            A game counts for every line it reached, by any move order, so one game can be in several rows. Decided is the
            average move the analysed games were won, lost or levelled for good. Under Repertoire, the shares are of the
            games that entered it, and book moves are your own.
          </Info>
        </>
      }
      actions={
        <>
          {up && (
            <Button kind="default" onClick={up.onSelect}>
              Back to {up.label}
            </Button>
          )}
          <Segmented
            label="Show results as"
            value={show}
            onChange={setShow}
            options={[
              { value: 'count', label: 'Count' },
              { value: 'percent', label: 'Percent' },
              ...(prepared ? [{ value: 'book' as const, label: 'Repertoire' }] : []),
            ]}
          />
        </>
      }
    >
      {rows.length === 0 ? (
        <p className="px-5 py-8 text-sm text-ink-3">No games here under these filters.</p>
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              <th className="nav:w-[32%]">Opening</th>
              <th className={`r ${show === 'book' ? 'hide-m' : ''}`}>Games</th>
              {show === 'book' ? (
                <>
                  <th className="r">In it</th>
                  <th className="r">Book moves</th>
                  <th className="r">You left</th>
                  <th className="r hide-m">They left</th>
                  <th className="r hide-m">Line ended</th>
                </>
              ) : (
                <>
                  <th className="r hide-m">Won</th>
                  <th className="r hide-m">Drawn</th>
                  <th className="r hide-m">Lost</th>
                  <th className="hide-m w-[13%]" aria-label="Results" />
                  <th className="r">Score</th>
                  <th className="r hide-m">Decided</th>
                  {rated && <th className="r">Rating</th>}
                </>
              )}
            </tr>
          </thead>
          <tbody>{rows.map(row => draw(row, 0, ''))}</tbody>
        </table>
      )}
    </Panel>
  )
}
