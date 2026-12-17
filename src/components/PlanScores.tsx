'use client'

import { useState } from 'react'
import { formatDay, scoreTotals } from '@/lib/plan'
import type { StudyPlan } from '@/types/chess'

/**
 * The plan's scores added up, a row per task, and every wrong one written down — which
 * is the list the review weeks work through. Nothing here until a task is scored.
 */
export default function PlanScores({ plan }: { plan: StudyPlan }) {
  const totals = scoreTotals(plan)
  const review = totals.flatMap(total => total.review.map(entry => ({ ...entry, task: total.text })))
  const [showReview, setShowReview] = useState(false)

  if (totals.length === 0) return null

  return (
    <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col gap-2">
      <h3 className="text-xs uppercase tracking-wide text-zinc-500">Scores</h3>

      <div className="flex flex-col divide-y divide-zinc-800/70">
        {totals.map(total => {
          const tried = total.right + total.wrong
          return (
            <div
              key={total.text}
              className="grid grid-cols-[minmax(0,1fr)_3.5rem_3.5rem_3.5rem] gap-2 items-center py-1.5"
            >
              <span className="text-xs text-zinc-300 truncate">{total.text || 'untitled task'}</span>
              <span className="text-sm font-mono text-emerald-400 text-right tabular-nums" title="right">
                {total.right}
              </span>
              <span className="text-sm font-mono text-red-400 text-right tabular-nums" title="wrong">
                {total.wrong}
              </span>
              <span className="text-xs font-mono text-zinc-400 text-right tabular-nums">
                {tried === 0 ? '—' : `${Math.round((total.right / tried) * 100)}%`}
              </span>
            </div>
          )
        })}
      </div>

      {review.length > 0 && (
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => setShowReview(open => !open)}
            aria-expanded={showReview}
            className="self-start text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
          >
            {showReview ? '−' : '+'} Wrong ones to review ({review.length})
          </button>
          {showReview && (
            <ul className="flex flex-col gap-1">
              {review.map((entry, index) => (
                <li key={index} className="text-xs text-zinc-400 flex gap-2 flex-wrap">
                  <span className="text-zinc-600 w-24 shrink-0">{formatDay(entry.at)}</span>
                  <span className="text-zinc-500 truncate max-w-[14rem]">{entry.task}</span>
                  {entry.which && <span className="text-zinc-600">{entry.which}</span>}
                  <span className="text-red-300">{entry.review}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
