'use client'

import { useState } from 'react'
import Panel from '@/components/Section'
import { Delta } from '@/components/ui/Figures'
import { INPUT } from '@/components/ui'
import { DAY_MS, formatDate, formatRange } from '@/lib/days'
import {
  TRACKED_POOLS,
  historyRange,
  seriesInRange,
  type PoolSeries,
  type RatingHistory,
} from '@/lib/rating-history'
import type { Source, TimeClass } from '@/types/chess'

/** Round numbers inside a range, two to four of them. */
export function ticks(low: number, high: number): number[] {
  const step = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find(size => (high - low) / size <= 4) ?? 2000
  const found: number[] = []
  for (let at = Math.ceil(low / step) * step; at <= high; at += step) found.push(at)
  return found
}

export function RatingChart({ series, from, to }: { series: PoolSeries; from: number; to: number }) {
  const low = series.low ?? 0
  const high = series.high ?? 0
  const pad = Math.max(5, (high - low) * 0.08)
  const y = (rating: number) => 100 - ((rating - low + pad) / (high - low + 2 * pad)) * 100
  const span = Math.max(DAY_MS, to - from)
  const line = series.points
    .map((point, i) => `${i === 0 ? 'M' : 'L'}${(((point.at - from) / span) * 100).toFixed(2)},${y(point.rating).toFixed(2)}`)
    .join(' ')
  const marks = ticks(low - pad, high + pad)

  return (
    <div>
      <div className="relative h-44 mr-10">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full overflow-visible"
          role="img"
          aria-label={`${series.pool.label}, ${formatRange(from, to)}: from ${series.first} to ${series.last}`}
        >
          {marks.map(mark => (
            <path key={mark} d={`M0,${y(mark)} H100`} className="stroke-line" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={line} fill="none" className="stroke-you" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {marks.map(mark => (
          <span
            key={mark}
            className="absolute left-full ml-2 -translate-y-1/2 text-xs text-ink-3"
            style={{ top: `${y(mark)}%` }}
          >
            {mark}
          </span>
        ))}
      </div>
      <div className="flex justify-between text-xs text-ink-3 mt-2 mr-10">
        {[0, 1 / 3, 2 / 3, 1].map(share => (
          <span key={share} className={share === 1 / 3 || share === 2 / 3 ? 'max-nav:hidden' : ''}>
            {formatDate(from + span * share)}
          </span>
        ))}
      </div>
    </div>
  )
}

/**
 * One rating over the window. It follows the period, the site and the time class, and
 * nothing else: there is no such thing as your rating in one opening.
 */
export default function RatingPanel({
  history,
  from,
  source,
  timeClass,
  title,
}: {
  history: RatingHistory
  /** The window's start, or null for everything the history knows. */
  from: number | null
  source: Source | 'both'
  /** The one class the slice covers, which picks the rating shown first. */
  timeClass?: TimeClass
  title?: string
}) {
  const [picked, setPicked] = useState<string | null>(null)

  // ends on the last day the history knows: today is not known without reading the clock
  const known = historyRange(history)
  const start = known === null ? 0 : Math.max(from ?? known.from, known.from)
  const pools = source === 'both' ? TRACKED_POOLS : TRACKED_POOLS.filter(pool => pool.source === source)
  const series = known === null ? [] : seriesInRange(history, start, known.to, pools).filter(e => e.points.length > 0)
  const shown =
    series.find(entry => entry.pool.id === picked) ??
    series.find(entry => entry.pool.timeClass === timeClass) ??
    series[0]

  return (
    <Panel
      title={title ?? 'Rating'}
      actions={
        series.length > 1 ? (
          <select
            aria-label="Which rating"
            value={shown.pool.id}
            onChange={event => setPicked(event.target.value)}
            className={INPUT}
          >
            {series.map(entry => (
              <option key={entry.pool.id} value={entry.pool.id}>
                {entry.pool.label}
              </option>
            ))}
          </select>
        ) : (
          shown && <span className="text-sm text-ink-3">{shown.pool.label}</span>
        )
      }
    >
      {!shown ? (
        <p className="text-sm text-ink-3">Nothing recorded for this site and period. It fills in as games are synced.</p>
      ) : (
        <>
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span className="text-2xl font-semibold text-ink">{shown.last}</span>
            {shown.change !== null && <Delta value={shown.change} className="font-semibold" />}
            <span className="text-sm text-ink-3">since {formatDate(start)}</span>
          </div>
          <RatingChart series={shown} from={start} to={known!.to} />
        </>
      )}
    </Panel>
  )
}
