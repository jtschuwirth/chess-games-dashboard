'use client'

import { useEffect, useRef } from 'react'

/**
 * A native `<dialog>` that follows `open`: Escape, the backdrop and focus are the
 * browser's, so the three ways anyone tries to close a box all work without a line of
 * ours. Whatever closes it — those three or a button calling `onClose` — ends in
 * `onClose`, which is the caller's to turn into `open={false}`.
 */
export default function Modal({
  open,
  onClose,
  width = '26rem',
  children,
}: {
  open: boolean
  onClose: () => void
  /** The widest it gets; it never runs past the window. */
  width?: string
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  // the dialog follows `open`: a DOM call to keep in step, not state to set
  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (open && !node.open) node.showModal()
    if (!open && node.open) node.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) event.currentTarget.close()
      }}
      style={{ width: `min(${width}, calc(100vw - 2rem))` }}
      className="m-auto max-h-[calc(100dvh-2rem)] rounded-2xl border border-zinc-800 bg-zinc-900 p-0 text-zinc-100 backdrop:bg-black/60"
    >
      {children}
    </dialog>
  )
}
