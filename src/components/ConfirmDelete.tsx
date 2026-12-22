'use client'

import { useState } from 'react'
import Button from '@/components/Button'
import Modal from '@/components/Modal'

/** A delete, asked about in a dialog that says what goes with it. */
export default function ConfirmDelete({
  onConfirm,
  label = 'Delete',
  ask = 'Delete this?',
  warning = 'This cannot be undone.',
  confirm,
  disabled = false,
  title,
  className = '',
}: {
  onConfirm: () => void
  /** Left out where a bin says it: `null` draws the icon alone. */
  label?: string | null
  /** The question the dialog asks. */
  ask?: string
  warning?: React.ReactNode
  /** What the button that does it says. */
  confirm?: string
  disabled?: boolean
  title?: string
  className?: string
}) {
  const [asking, setAsking] = useState(false)
  return (
    <>
      <Button
        kind={label === null ? 'quiet' : 'danger'}
        icon={label === null ? 'trash' : undefined}
        disabled={disabled}
        title={title}
        aria-label={label === null ? (title ?? 'Delete') : undefined}
        onClick={() => setAsking(true)}
        className={className}
      >
        {label}
      </Button>
      <Modal open={asking} onClose={() => setAsking(false)}>
        <div className="p-5 flex flex-col gap-3">
          <h2 className="text-md font-semibold text-ink">{ask}</h2>
          <div>{warning}</div>
          <div className="mt-2 flex justify-end gap-2">
            <Button kind="default" onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button
              kind="danger"
              onClick={() => {
                setAsking(false)
                onConfirm()
              }}
            >
              {confirm ?? label ?? 'Delete'}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  )
}
