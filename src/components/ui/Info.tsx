'use client'

import { useId } from 'react'
import Icon from '@/components/ui/Icon'

/** How to read the figure it sits beside. It opens on a press, so a phone has it too. */
export default function Info({ label, children }: { label: string; children: React.ReactNode }) {
  const id = useId()
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label={label}
        className="inline-flex items-center justify-center w-[26px] h-[26px] -my-1 ml-1 align-middle rounded-control text-ink-3 hover:text-ink hover:bg-raised transition-colors"
      >
        <Icon name="info" />
      </button>
      <div
        id={id}
        popover="auto"
        className="m-auto w-[min(24rem,calc(100vw-2rem))] p-5 rounded-card border border-line-strong bg-surface text-base font-normal text-ink-2 shadow-[0_18px_50px_#0009]"
      >
        {children}
      </div>
    </>
  )
}
