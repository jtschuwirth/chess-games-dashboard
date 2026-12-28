'use client'

import {
  planRatingWindow,
  weekRatingWindow,
  type PlanPosition,
  type RatingWindow,
} from '@/lib/plan'
import Chip from '@/components/Chip'
import Panel from '@/components/Section'
import { Delta, Stat } from '@/components/ui/Figures'
import {
  daysKnown,
  poolsFollowed,
  poolsIn,
  ratingOn,
  type RatingHistory,
  type TrackedPool,
} from '@/lib/rating-history'
import type { StudyPlan } from '@/types/chess'

interface Row {
  pool: TrackedPool
  start: number | null
  end: number | null
  change: number | null
}

/**
 * Each pool read at both ends of a window, or null when the history says nothing about
 * any of them — which is what keeps an empty table off the screen.
 */
function readRows(history: RatingHistory, window: RatingWindow, pools: TrackedPool[]): Row[] | null {
  const rows = pools.map(pool => {
    const start = ratingOn(history, pool.id, window.start)
    const end = ratingOn(history, pool.id, window.end)

    return { pool, start, end, change: start !== null && end !== null ? end - start : null }
  })

  return rows.some(row => row.start !== null || row.end !== null) ? rows : null
}

/** The last day the history knows anything about, which is what "now" is read as. */
function lastKnown(history: RatingHistory): string | undefined {
  const days = daysKnown(history)
  return days[days.length - 1]
}

/** The first rating the plan follows that is known, for the row of figures at the top. */
export function PlanRatingStat({ plan, history }: { plan: StudyPlan; history: RatingHistory }) {
  const window = planRatingWindow(plan, lastKnown(history))
  const row =
    window && readRows(history, window, poolsFollowed(plan.pools, history))?.find(entry => entry.end !== null)
  if (!row) return null

  return (
    <Stat
      value={
        <>
          {row.end} {row.change !== null && <Delta value={row.change} className="text-base font-medium" />}
        </>
      }
      label={`${row.pool.label} since it started`}
    />
  )
}

/**
 * What the plan has been worth: your rating going into it against where it stands now, or
 * where it stood on the plan's last day once that is behind you.
 */
export function PlanRatings({
  plan,
  history,
  onPools,
}: {
  plan: StudyPlan
  history: RatingHistory
  /** The ratings this plan follows changed; saved with the rest of the plan. */
  onPools: (pools: string[]) => void
}) {
  const followed = poolsFollowed(plan.pools, history)
  const window = planRatingWindow(plan, lastKnown(history))
  const rows = window && followed.length > 0 ? readRows(history, window, followed) : null

  function toggle(id: string) {
    const ids = followed.map(pool => pool.id)
    onPools(ids.includes(id) ? ids.filter(entry => entry !== id) : [...ids, id])
  }

  return (
    <Panel title="Rating">
      <div className="flex gap-1.5 flex-wrap" role="group" aria-label="Ratings this plan follows">
        {poolsIn(history).map(pool => (
          <Chip
            key={pool.id}
            active={followed.some(entry => entry.id === pool.id)}
            onClick={() => toggle(pool.id)}
            title={`Follow ${pool.label} on this plan`}
          >
            {pool.label}
          </Chip>
        ))}
      </div>
      {window && rows ? (
        <div className="-mx-4 nav:-mx-5 border-t border-line">
<table className="tbl">
          <thead>
            <tr>
              <th>Rating</th>
              <th className="r">Start</th>
              <th className="r">{window.over ? 'End' : 'Now'}</th>
              <th className="r">Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.pool.id}>
                <td>{row.pool.label}</td>
                <td className="r">{row.start ?? 'None'}</td>
                <td className="r">{row.end ?? 'None'}</td>
                <td className="r">{row.change === null ? '' : <Delta value={row.change} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
</div>
      ) : (
        <p className="text-sm text-ink-3">
          {followed.length === 0 ? 'No rating followed.' : 'No ratings recorded for these yet.'}
        </p>
      )}
    </Panel>
  )
}

/**
 * The same for one week, as a line. A finished week ends on its own last day, which is
 * where the next one starts; a week still to come says nothing.
 */
export function WeekRatings({
  plan,
  index,
  today,
  history,
}: {
  plan: StudyPlan
  index: number
  today: PlanPosition | null
  history: RatingHistory
}) {
  const window = today && index > today.week ? null : weekRatingWindow(plan, index, lastKnown(history))
  const rows = (window && readRows(history, window, poolsFollowed(plan.pools, history)))?.filter(row => row.end !== null)

  return rows?.map(row => (
    <span key={row.pool.id} className="text-sm text-ink-3">
      {row.pool.label} {row.start !== null && `${row.start} to `}
      <span className="text-ink">{row.end}</span> {row.change !== null && <Delta value={row.change} />}
    </span>
  ))
}
