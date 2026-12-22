'use client'

import Panel from '@/components/Section'
import { formatDate } from '@/lib/days'
import { scoreTotals } from '@/lib/plan'
import type { StudyPlan } from '@/types/chess'

/**
 * The plan's scores added up, a row per task, and every wrong one, which is the list the
 * review weeks work through. Nothing here until a task is scored.
 */
export default function PlanScores({ plan }: { plan: StudyPlan }) {
  const totals = scoreTotals(plan)
  const review = totals.flatMap(total => total.review.map(entry => ({ ...entry, task: total.text })))

  if (totals.length === 0) return null

  return (
    <Panel title="Scores">
      <div className="-mx-4 nav:-mx-5 border-t border-line">
<table className="tbl">
        <thead>
          <tr>
            <th>Task</th>
            <th className="r">Points</th>
            <th className="r">Share</th>
          </tr>
        </thead>
        <tbody>
          {totals.map(total => (
            <tr key={total.text}>
              <td>{total.text || 'Unnamed task'}</td>
              <td className="r whitespace-nowrap">
                {total.got} of {total.of}
              </td>
              <td className="r">{total.of === 0 ? '' : `${Math.round((total.got / total.of) * 100)}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
</div>

      {review.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-ink-2 hover:text-ink">
            {review.length} {review.length === 1 ? 'day has' : 'days have'} wrong ones to review
          </summary>
          <ul className="mt-2 divide-y divide-line">
            {review.map((entry, index) => (
              <li key={index} className="py-2 flex gap-x-3 flex-wrap text-sm">
                <span className="text-ink-3 w-16 shrink-0">{formatDate(entry.at)}</span>
                <span className="flex-1 min-w-0">{entry.task}</span>
                <span className="text-loss">{entry.review}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  )
}
