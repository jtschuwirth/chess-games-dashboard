'use client'

import { useState } from 'react'
import ColorDot from '@/components/ColorDot'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import { formatTimeControl } from '@/lib/clocks'
import { botLabel } from '@/lib/practice'
import { treeFromMoves, type MoveTree, type Path } from '@/lib/movetree'
import type { GameResult, PracticeGame } from '@/types/chess'

export const TRY_RESULT: Record<GameResult, { label: string; ink: string }> = {
  win: { label: 'won', ink: 'text-emerald-400' },
  draw: { label: 'drew', ink: 'text-zinc-300' },
  loss: { label: 'lost', ink: 'text-red-400' },
}

/**
 * Your tries at one position against Maia, newest first: who, at what clock, and how it went.
 * A press opens the try on a board to step through — what you push around on it is not kept.
 */
export default function TryList({ tries }: { tries: PracticeGame[] }) {
  const [open, setOpen] = useState<{ at: number; tree: MoveTree; path: Path } | null>(null)
  const shown = open && tries.find(one => one.at === open.at)

  const toggle = (one: PracticeGame) =>
    setOpen(open?.at === one.at ? null : { at: one.at, tree: treeFromMoves(one.moves, one.fen), path: [] })

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-0.5 text-xs text-zinc-400 max-h-32 overflow-y-auto">
        {tries.map(one => (
          <li key={one.at}>
            <button
              type="button"
              onClick={() => toggle(one)}
              aria-expanded={open?.at === one.at}
              className={`w-full flex items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-zinc-800 ${
                open?.at === one.at ? 'bg-zinc-800' : ''
              }`}
            >
              <span className={`w-9 font-medium ${TRY_RESULT[one.result].ink}`}>{TRY_RESULT[one.result].label}</span>
              <ColorDot color={one.color} />
              <span>
                {botLabel(one)} · {one.control ? formatTimeControl(one.control) : 'no clock'}
              </span>
              <span className="text-zinc-600 ml-auto">
                {one.ending}
                {one.tookBack && ' · with take backs'}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open && shown && (
        <MoveTreeBoard
          tree={open.tree}
          path={open.path}
          onPath={path => setOpen({ ...open, path })}
          onTree={(tree, path) => setOpen({ ...open, tree, path })}
          orientation={shown.color}
        />
      )}
    </div>
  )
}
