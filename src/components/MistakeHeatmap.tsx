'use client'

import { useMemo } from 'react'
import Button from '@/components/Button'
import Panel from '@/components/Section'
import { heatBySquare, heatmapOf, type MistakeRow } from '@/lib/mistakes'

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']

/** The squares that lead, in a sentence: "e4, e5 and e1 lead with 6 each." */
function leaders(rows: MistakeRow[]): string {
  const heat = heatmapOf(rows)
  const most = Math.max(...heat.map(entry => entry.count))
  const names = heat.filter(entry => entry.count === most).map(entry => entry.square)
  if (names.length > 4) return ''
  if (names.length === 1) return `${names[0]} leads with ${most}.`
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)} lead with ${most} each.`
}

/**
 * Where the mistakes land, drawn on a board you can pick from.
 *
 * The squares are the squares: a Black game is not mirrored, or the square marked e5 would
 * hold Black's e4 mistakes too. `rows` arrives without the square filter applied, or picking
 * e5 would leave a board with one square on it and nothing else to pick. Two pale squares
 * rather than the board's green, so the red reads as one scale.
 */
export default function MistakeHeatmap({
  rows,
  selected,
  onToggle,
  onClear,
}: {
  /** Every marked move in the slice except for this panel's own filter. */
  rows: MistakeRow[]
  selected: string[]
  onToggle: (square: string) => void
  onClear: () => void
}) {
  const heat = useMemo(() => heatBySquare(rows), [rows])

  return (
    <Panel
      title="Where they land"
      actions={
        selected.length > 0 && (
          <Button kind="quiet" size="sm" icon="close" onClick={onClear} title="Show every square again">
            {selected.join(', ')}
          </Button>
        )
      }
    >
      <div className="grid grid-cols-8 w-full max-w-[24rem] mx-auto aspect-square rounded-control overflow-hidden">
        {/* rank 8 at the top, the way a diagram is drawn */}
        {Array.from({ length: 8 }, (_, row) => 8 - row).flatMap(rank =>
          FILES.map(file => {
            const square = `${file}${rank}`
            const entry = heat.get(square)
            const count = entry?.count ?? 0
            const share = entry?.share ?? 0
            const on = selected.includes(square)
            const light = (FILES.indexOf(file) + rank) % 2 === 1
            const name = `${square}, ${count} ${count === 1 ? 'mistake' : 'mistakes'}`
            return (
              <button
                key={square}
                type="button"
                onClick={() => onToggle(square)}
                disabled={count === 0 && !on}
                aria-pressed={on}
                aria-label={name}
                title={name}
                className={`relative aspect-square flex items-center justify-center text-sm font-semibold focus-visible:z-10 disabled:cursor-default ${
                  light ? 'bg-board-light' : 'bg-[#d3d6bb]'
                } ${share > 0.6 ? 'text-white' : 'text-action-ink'} ${
                  on ? 'z-10 outline-3 -outline-offset-3 outline-you' : ''
                }`}
              >
                {count > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 bg-[#c63d35]"
                    style={{ opacity: 0.14 + share * 0.82 }}
                  />
                )}
                <span className="relative">{count > 0 && count}</span>
                {rank === 1 && (
                  <span className="absolute bottom-0 right-1 text-xs font-medium opacity-60 max-nav:hidden">{file}</span>
                )}
                {file === 'a' && (
                  <span className="absolute top-0 left-1 text-xs font-medium opacity-60 max-nav:hidden">{rank}</span>
                )}
              </button>
            )
          }),
        )}
      </div>
      <p className="text-sm text-ink-3">
        {rows.length === 0 ? 'Nothing marked here.' : `Select a square to filter to it. ${leaders(rows)}`}
      </p>
    </Panel>
  )
}
