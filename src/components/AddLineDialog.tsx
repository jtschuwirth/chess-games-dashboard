'use client'

import { useState } from 'react'
import Modal from '@/components/Modal'
import { DIALOG_CHOICE } from '@/components/ui'
import { lineTokens } from '@/lib/board'

/**
 * A line off the board, asked which kind it is: one you would play or one you ruled out.
 *
 * It offers the whole line the move belongs to, and pressing a move ends it there, since
 * the tail of a line you have been pushing around is often not part of the point.
 */
export default function AddLineDialog({
  ply,
  line,
  target,
  blocked,
  onAdd,
  onClose,
}: {
  /** The ply the line starts on, for its numbering. */
  ply: number
  /** The line asked about, or null when the dialog is closed. */
  line: string[] | null
  /** What it will be written on, where that is not the one thing on screen. */
  target?: string
  /** Why it cannot be added, shown in place of the two answers. */
  blocked?: string
  onAdd: (line: string, rejected: boolean) => void
  onClose: () => void
}) {
  return (
    <Modal open={line !== null} onClose={onClose}>
      {/* keyed by the line, so where you ended the last one is not carried over */}
      {line && <Choices key={line.join(' ')} ply={ply} line={line} target={target} blocked={blocked} onAdd={onAdd} onClose={onClose} />}
    </Modal>
  )
}

function Choices({
  ply,
  line,
  target,
  blocked,
  onAdd,
  onClose,
}: {
  ply: number
  line: string[]
  target?: string
  blocked?: string
  onAdd: (line: string, rejected: boolean) => void
  onClose: () => void
}) {
  const [length, setLength] = useState(line.length)

  const add = (rejected: boolean) => {
    onAdd(line.slice(0, length).join(' '), rejected)
    onClose()
  }

  return (
    <div className="flex flex-col gap-4 p-5">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-[15px] font-semibold">Add this line to the review</h2>
        {target && <p className="text-[13px] text-zinc-400">{target}</p>}
        <div className="flex flex-wrap gap-x-1 gap-y-1 font-mono text-sm">
          {lineTokens(ply, line).map((token, at) => (
            <button
              key={at}
              type="button"
              onClick={() => setLength(at + 1)}
              title="End the line here"
              className={`px-1 py-1 sm:py-0 rounded hover:bg-zinc-800 transition-colors ${
                at < length ? 'text-zinc-100' : 'text-zinc-600 line-through'
              }`}
            >
              {token.prefix} {token.san}
            </button>
          ))}
        </div>
        {line.length > 1 && !blocked && <p className="text-xs text-zinc-500">Press a move to end the line there.</p>}
      </div>

      {blocked ? (
        <p className="text-[13px] text-zinc-400">{blocked}</p>
      ) : (
        <div className="flex flex-col gap-2">
          <button type="button" onClick={() => add(false)} className={DIALOG_CHOICE}>
            Would play
          </button>
          <button type="button" onClick={() => add(true)} className={DIALOG_CHOICE}>
            Ruled out
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={onClose}
        className="self-end text-[13px] text-zinc-400 hover:text-zinc-100 transition-colors"
      >
        Cancel
      </button>
    </div>
  )
}
