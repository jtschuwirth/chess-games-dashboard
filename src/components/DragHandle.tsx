'use client'

import type { ButtonHTMLAttributes } from 'react'

/**
 * The handle a row is dragged by: three lines, the way a playlist draws it.
 *
 * Drawn rather than typed as `≡` or `☰` — the board's own lesson about glyphs, since a
 * character renders differently per font and can render as nothing at all, and an empty
 * box on the one control you are looking for is the worst place for that. It is a real
 * button, so it takes focus and answers ↑ and ↓, which is the whole feature for anyone
 * without a pointer.
 */
export default function DragHandle({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={`shrink-0 p-1 -m-1 rounded text-zinc-500 hover:text-zinc-200 focus-visible:text-zinc-100 focus-visible:outline focus-visible:outline-1 focus-visible:outline-zinc-500 cursor-grab active:cursor-grabbing touch-none select-none transition-colors ${className}`}
    >
      <svg viewBox="0 0 12 10" aria-hidden="true" className="w-3.5 h-3" fill="currentColor">
        <rect x="0" y="0" width="12" height="1.6" rx="0.8" />
        <rect x="0" y="4.2" width="12" height="1.6" rx="0.8" />
        <rect x="0" y="8.4" width="12" height="1.6" rx="0.8" />
      </svg>
    </button>
  )
}
