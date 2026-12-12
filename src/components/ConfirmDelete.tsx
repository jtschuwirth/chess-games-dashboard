'use client'

import { useState } from 'react'

/**
 * A delete that asks once, inline: the first press turns it into `Really delete?` beside
 * a Keep, the second does it. `warning` is what will go with it, said while it asks.
 * Ten screens each held their own `confirming` flag for this.
 */
export default function ConfirmDelete({
  onConfirm,
  label = 'Delete',
  ask = 'Really delete?',
  warning,
  disabled = false,
  title,
  className = '',
}: {
  onConfirm: () => void
  label?: React.ReactNode
  ask?: string
  warning?: React.ReactNode
  disabled?: boolean
  title?: string
  className?: string
}) {
  const [confirming, setConfirming] = useState(false)
  return (
    <span className={`inline-flex items-center gap-2 text-xs ${className}`}>
      {confirming && warning && <span className="text-zinc-400">{warning}</span>}
      <button
        type="button"
        onClick={() => (confirming ? onConfirm() : setConfirming(true))}
        disabled={disabled}
        title={confirming ? 'This cannot be undone' : title}
        className={`transition-colors disabled:opacity-30 ${
          confirming ? 'text-red-400 font-medium hover:text-red-300' : 'text-zinc-600 hover:text-red-400'
        }`}
      >
        {confirming ? ask : label}
      </button>
      {confirming && (
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="text-zinc-500 hover:text-zinc-200 transition-colors"
        >
          Keep
        </button>
      )}
    </span>
  )
}
