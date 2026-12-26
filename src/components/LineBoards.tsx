'use client'

import { useMemo, useState } from 'react'
import MoveNotes from '@/components/MoveNotes'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import { INPUT } from '@/components/ui'
import Segmented from '@/components/ui/Segmented'
import { commentedNodes, lineHome, lineOrientation, lineTree } from '@/lib/pattern'
import { sansAlong, type Path } from '@/lib/movetree'
import type { Color, PatternLine } from '@/types/chess'

/** Draws the way to play a board's position on: where its line starts, and the moves to it. */
export type PlayFrom = (startFen: string, line: string[], color: Color) => React.ReactNode

/**
 * A line as something to read: the board, what is written on the whole thing, and what is
 * written on each move.
 *
 * Several lines are a choice over one board rather than a column of boards, since the
 * question a second example answers is "what does this look like somewhere else".
 */
export default function LineBoards({
  lines,
  /** Whether the commentary sits beside the board, for a caller with a page's width. */
  split = false,
  playFrom,
  under,
}: {
  lines: PatternLine[]
  split?: boolean
  playFrom?: PlayFrom
  /** What goes under a line's board, by its place in the list. */
  under?: (index: number) => React.ReactNode
}) {
  const [shown, setShown] = useState(0)

  if (lines.length === 0) return null

  const at = Math.min(shown, lines.length - 1)
  const line = lines[at]
  const options = lines.map((entry, index) => ({
    value: index,
    label: entry.title.trim() || `Example ${index + 1}`,
  }))

  return (
    <div className="flex flex-col gap-3 min-w-0">
      {lines.length > 5 ? (
        <select
          aria-label="Example"
          value={at}
          onChange={event => setShown(Number(event.target.value))}
          className={`${INPUT} self-start max-w-full`}
        >
          {options.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        lines.length > 1 && <Segmented label="Example" options={options} value={at} onChange={setShown} />
      )}

      {lines.length === 1 && line.title.trim().length > 0 && (
        <h3 className="text-base font-medium text-ink">{line.title}</h3>
      )}

      {/* keyed by which line is showing, so the cursor goes home when you swap */}
      <OneBoard key={at} line={line} split={split} playFrom={playFrom} />
      {under?.(at)}
    </div>
  )
}

/** One line on a board. The cursor is out here, because the comments need it too. */
function OneBoard({ line, split, playFrom }: { line: PatternLine; split: boolean; playFrom?: PlayFrom }) {
  const tree = useMemo(() => lineTree(line), [line])
  const home = useMemo(() => lineHome(tree, line.startPly), [tree, line.startPly])
  const [moved, setMoved] = useState<Path | null>(null)
  const path = moved ?? home
  const note = line.note.trim().length > 0
  const written = note || commentedNodes(tree).length > 0

  return (
    <div className={split && written ? 'grid nav:grid-cols-2 gap-4 items-start' : 'flex flex-col gap-3'}>
      <div className="min-w-0">
        <MoveTreeBoard
          tree={tree}
          path={path}
          onPath={setMoved}
          orientation={lineOrientation(line)}
          home={home}
          footer={playFrom?.(tree.startFen, sansAlong(tree, path), lineOrientation(line))}
        />
      </div>
      {written && (
        <div className="min-w-0 flex flex-col gap-3">
          {note && <p className="text-base text-ink-2 whitespace-pre-wrap">{line.note}</p>}
          <MoveNotes tree={tree} path={path} onPath={setMoved} />
        </div>
      )}
    </div>
  )
}
