'use client'

import Button from '@/components/Button'
import Modal from '@/components/Modal'

/** A short form in a dialog: its fields, what went wrong, and the one button that saves it. */
export default function FormDialog({
  open,
  onClose,
  title,
  submit,
  busy = false,
  disabled = false,
  error,
  width,
  onSubmit,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  /** What the saving button says. */
  submit: string
  busy?: boolean
  disabled?: boolean
  error?: string | null
  width?: string
  onSubmit: () => void
  children: React.ReactNode
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} width={width ?? '30rem'}>
      <form
        onSubmit={event => {
          event.preventDefault()
          if (!busy && !disabled) onSubmit()
        }}
      >
        <div className="p-5 flex flex-col gap-4">{children}</div>
        <div className="sticky bottom-0 flex items-center justify-end gap-2 flex-wrap px-5 py-3.5 bg-surface border-t border-line">
          {error && (
            <span role="alert" className="mr-auto text-sm text-loss">
              {error}
            </span>
          )}
          <Button kind="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy} disabled={disabled}>
            {submit}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
