'use client'

import { useId, useRef } from 'react'
import Icon, { type IconName } from '@/components/ui/Icon'

/**
 * A button showing a value, and the small panel that changes it. A native popover, so it
 * sits over everything, and Escape and a press outside close it.
 */
export default function Menu({
  label,
  value,
  set,
  width = '18rem',
  compact,
  icon,
  children,
}: {
  label: string
  value?: React.ReactNode
  /** Whether it narrows anything: a set filter is blue. */
  set?: boolean
  width?: string
  /** The value alone, at one width, where there is a button on every row. The label is still its name. */
  compact?: boolean
  /** An icon in place of the name and value, for a menu of things to do. */
  icon?: IconName
  /** Handed a way to close itself, for a choice that ends the visit. */
  children: (close: () => void) => React.ReactNode
}) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  function place() {
    const at = button.current?.getBoundingClientRect()
    const node = panel.current
    if (!at || !node) return
    // from low on the page it moves up, but never past what leaves it 200px
    const top = Math.min(at.bottom + 6, window.innerHeight - Math.min(node.offsetHeight, 200) - 12)
    node.style.top = `${top}px`
    node.style.maxHeight = `${Math.max(200, window.innerHeight - top - 14)}px`
    node.style.left = `${Math.max(12, Math.min(at.left, window.innerWidth - node.offsetWidth - 12))}px`
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        aria-label={icon ? label : compact ? `${label}: ${value}` : undefined}
        title={icon ? label : compact ? `${label}: ${value}` : undefined}
        className={`inline-flex items-center gap-2 h-[34px] max-nav:h-10 px-3 rounded-control border text-sm whitespace-nowrap shrink-0 transition-colors ${
          compact ? 'w-[8.25rem] justify-between' : ''
        } ${
          set ? 'bg-fill-you border-you text-you' : 'bg-surface border-line-strong text-ink-2 hover:text-ink'
        }`}
      >
        {icon ? (
          <Icon name={icon} />
        ) : (
          <>
            {!compact && label}
            <span
              className={`font-medium max-w-48 truncate ${set ? 'text-you' : compact ? 'text-ink-3' : 'text-ink'}`}
            >
              {value}
            </span>
            <Icon name="down" size="w-3.5 h-3.5" />
          </>
        )}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        aria-label={label}
        onToggle={event => {
          if (event.newState === 'open') place()
        }}
        style={{ width: `min(${width}, calc(100vw - 24px))` }}
        className="fixed inset-auto m-0 p-4 overflow-y-auto rounded-card border border-line-strong bg-surface text-ink-2 shadow-[0_18px_50px_#0009]"
      >
        {children(() => document.getElementById(id)?.hidePopover())}
      </div>
    </>
  )
}
