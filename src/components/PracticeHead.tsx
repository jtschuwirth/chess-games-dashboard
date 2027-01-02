'use client'

import { useEffect } from 'react'
import Button from '@/components/Button'
import SavedFilters from '@/components/SavedFilters'
import PageHeader from '@/components/ui/PageHeader'
import type { BackTarget } from '@/lib/nav'
import type { Training } from '@/lib/training'

const PARTS: { value: Exclude<Training, 'stats'>; label: string; what: string }[] = [
  { value: 'games', label: 'My mistakes', what: 'Moves from your games you wrote up, starred, or the engine marked' },
  { value: 'openings', label: 'Openings', what: 'The moves of your repertoire, asked one at a time' },
  { value: 'play', label: 'Drills', what: 'Positions you picked, played out against the engine' },
  { value: 'internalise', label: 'Internalise patterns', what: 'Does the pattern work in the position shown, and why?' },
  { value: 'exercises', label: 'Exercises', what: 'Positions you solved on your sheets' },
]

export interface HeadProps {
  userId: string
  part: Training
  crumb?: BackTarget
  onPick: (part: Training) => void
  /** The filters the part has on, once it has loaded, and how it takes others. */
  filters?: { query: string; apply: (params: URLSearchParams) => void }
  onApply: (query: string | null) => void
}

/** What each kind of training is handed. */
export interface TrainingProps {
  userId: string
  /** What it opens on. It keeps the address itself from there. */
  address: URLSearchParams
  crumb?: BackTarget
  /** The top of the page, drawn while you are choosing and not while you are answering. */
  head: (filters?: HeadProps['filters']) => React.ReactNode
}

/** Keeps the filters of a part in the address, beside the page that linked here. */
export function useAddress(query: string, address: URLSearchParams) {
  const from = address.get('from')
  useEffect(() => {
    const next = new URLSearchParams(query)
    if (from) next.set('from', from)
    window.history.replaceState(null, '', `${window.location.pathname}?${next}`)
  }, [query, from])
}

/** The top of Practice: what to train, and the filters you saved. */
export default function PracticeHead({ userId, part, crumb, onPick, filters, onApply }: HeadProps) {
  const stats = part === 'stats'
  return (
    <>
      <PageHeader
        title={stats ? 'Practice stats' : 'Practice'}
        crumb={crumb}
        sub={stats ? 'Where your answers go wrong, so you know what to work on.' : 'Pick what to train.'}
        actions={
          <Button kind="default" icon={stats ? 'target' : 'chart'} onClick={() => onPick(stats ? 'games' : 'stats')}>
            {stats ? 'Back to practice' : 'Stats'}
          </Button>
        }
      />
      {!stats && (
        <div className="grid gap-3 grid-cols-2 nav:grid-cols-3 xl:grid-cols-5">
          {PARTS.map(({ value, label, what }) => {
            const on = part === value
            return (
              <button
                key={value}
                type="button"
                aria-pressed={on}
                onClick={() => onPick(value)}
                className={`flex flex-col text-left px-4 py-3.5 rounded-card border transition-colors ${
                  on ? 'border-you bg-fill-you' : 'border-line bg-surface hover:border-line-strong'
                }`}
              >
                <span className="block font-semibold text-ink">{label}</span>
                <span className="block mt-1 text-sm max-nav:hidden">{what}</span>
              </button>
            )
          })}
        </div>
      )}
      {filters && (
        <SavedFilters userId={userId} current={filters.query} onApply={onApply} />
      )}
    </>
  )
}
