'use client'

import { useSyncExternalStore } from 'react'

const PHONE = '(max-width: 899px)'

/** Whether this is a phone's width, for a default that CSS cannot express. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    listener => {
      const query = window.matchMedia(PHONE)
      query.addEventListener('change', listener)
      return () => query.removeEventListener('change', listener)
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  )
}

/** The one card: a title, what the title carries, its controls, and the body. */
export default function Panel({
  title,
  meta,
  actions,
  children,
  flush = false,
  className = '',
}: {
  title?: React.ReactNode
  /** The figure or fact belonging to the card as a whole. */
  meta?: React.ReactNode
  actions?: React.ReactNode
  children?: React.ReactNode
  /** The body runs to the card's edges: rows and tables carry their own padding. */
  flush?: boolean
  className?: string
}) {
  return (
    <section className={`bg-surface border border-line rounded-card overflow-clip min-w-0 ${className}`}>
      {title && (
        <div className="flex items-center gap-x-3 gap-y-2 min-h-14 px-4 nav:px-5 py-3.5 flex-wrap">
          <h2 className="text-md font-semibold text-ink">{title}</h2>
          {meta && <span className="text-sm text-ink-3 min-w-0">{meta}</span>}
          {actions && <div className="ml-auto flex items-center gap-2 flex-wrap">{actions}</div>}
        </div>
      )}
      {children && (
        <div
          className={
            flush
              ? title
                ? 'border-t border-line'
                : ''
              : `px-4 nav:px-5 pb-5 flex flex-col gap-4 ${title ? '' : 'pt-5'}`
          }
        >
          {children}
        </div>
      )}
    </section>
  )
}

/** One setting: its name and what it does on the left, its control on the right. */
export function SettingRow({
  label,
  hint,
  children,
}: {
  label?: React.ReactNode
  hint?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="border-t border-line first:border-t-0 px-4 nav:px-5 py-4 grid grid-cols-1 nav:grid-cols-2 gap-x-8 gap-y-3 items-center">
      {label && (
        <div>
          <div className="text-sm font-medium text-ink">{label}</div>
          {hint && <div className="text-sm text-ink-3">{hint}</div>}
        </div>
      )}
      <div className={`min-w-0 flex items-center gap-2 flex-wrap ${label ? '' : 'nav:col-span-2'}`}>{children}</div>
    </div>
  )
}
