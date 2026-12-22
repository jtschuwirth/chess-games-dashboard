'use client'

import { useEffect, useRef } from 'react'
import Button from '@/components/Button'

/**
 * A native `<dialog>` that follows an `open` prop, so Escape, the backdrop and where focus
 * goes are the browser's. A press on the backdrop closes it.
 */
export default function Modal({
  open,
  onClose,
  title,
  width = '26rem',
  children,
}: {
  open: boolean
  onClose: () => void
  /** With one, the dialog draws its own head, with a way to close it. */
  title?: string
  /** The widest it gets; it never runs past the window. */
  width?: string
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  // the dialog follows `open`: a DOM call to keep in step, not state to set
  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (open && !node.open) {
      node.showModal()
      // showModal focuses the close button; a form names the box to start in instead
      node.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
    if (!open && node.open) node.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) event.currentTarget.close()
      }}
      aria-label={title}
      style={{ width: `min(${width}, calc(100vw - 2rem))` }}
      className="m-auto max-h-[calc(100dvh-2rem)] rounded-card border border-line-strong bg-surface p-0 text-base text-ink-2 shadow-[0_18px_50px_#0009] backdrop:bg-black/60"
    >
      {title && (
        <div className="flex items-center gap-3 pl-5 pr-3 py-3 border-b border-line">
          <h2 className="text-md font-semibold text-ink">{title}</h2>
          <Button kind="quiet" icon="close" aria-label="Close" onClick={onClose} className="ml-auto" />
        </div>
      )}
      {children}
    </dialog>
  )
}
