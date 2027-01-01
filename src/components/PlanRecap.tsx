'use client'

import PlanBrief from '@/components/PlanBrief'
import { PlanRatings } from '@/components/PlanRatings'
import PlanScores from '@/components/PlanScores'
import Panel from '@/components/Section'
import { LINK } from '@/components/ui'
import { Progress, ResultBar } from '@/components/ui/Figures'
import { formatDate, formatDay } from '@/lib/days'
import { weekLabel, weekRange } from '@/lib/plan'
import type { PlanRecap as Recap } from '@/lib/plan-recap'
import type { RatingHistory } from '@/lib/rating-history'
import type { StudyPlan } from '@/types/chess'

/** What a plan has come to: what got done and what did not, the games, the notes. */
export default function PlanRecap({
  plan,
  recap,
  history,
  onWeek,
  onChange,
}: {
  plan: StudyPlan
  recap: Recap
  history: RatingHistory
  onWeek: (index: number) => void
  onChange: (update: (current: StudyPlan) => StudyPlan) => void
}) {
  const { tasks, once, weeks, weekdays, games, notes } = recap

  return (
    <div className="grid nav:grid-cols-2 gap-5 items-start">
      <div className="flex flex-col gap-5 min-w-0">
        <PlanBrief plan={plan} onChange={onChange} />

        <Panel title="Tasks" meta="Most left undone first" flush>
          <ul className="divide-y divide-line">
            {tasks.map(task => (
              <Row key={task.text} name={task.text || 'Unnamed task'} hint={`${task.days} days`} {...task} />
            ))}
            {once.total > 0 && (
              <Row name={once.text} hint={`${once.days} ${once.days === 1 ? 'task' : 'tasks'}`} {...once} />
            )}
          </ul>
        </Panel>

        <Panel title="By week" flush>
          <ul className="divide-y divide-line">
            {weeks.map((week, index) => (
              <Row
                key={index}
                name={
                  <button type="button" className={LINK} onClick={() => onWeek(index)}>
                    {weekLabel(plan.weeks[index], index)}
                  </button>
                }
                hint={weekRange(plan, index)}
                {...week}
              />
            ))}
          </ul>
        </Panel>
      </div>

      <div className="flex flex-col gap-5 min-w-0">
        <PlanRatings plan={plan} history={history} onPools={pools => onChange(current => ({ ...current, pools }))} />

        <Panel title="Games played" flush>
          {games.length === 0 ? (
            <p className="px-4 nav:px-5 py-4 text-sm text-ink-3">No games on these days.</p>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>Played at</th>
                  <th className="r">Games</th>
                  <th className="hide-m">Results</th>
                  <th className="r">Score</th>
                  <th className="r" title="Games reviewed, and how many have a move written up in full">
                    Reviewed
                  </th>
                </tr>
              </thead>
              <tbody>
                {games.map(pool => (
                  <tr key={pool.label}>
                    <td>{pool.label}</td>
                    <td className="r">{pool.total}</td>
                    <td className="hide-m">
                      <ResultBar {...pool} />
                    </td>
                    <td className="r">{Math.round(pool.score)}%</td>
                    <td className="r" title={`${pool.written} written up in full`}>
                      {pool.reviewed}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title="By weekday" flush>
          <ul className="divide-y divide-line">
            {weekdays.map(day => (
              <Row key={day.at} name={formatDay(day.at).split(' ')[0]} {...day} />
            ))}
          </ul>
        </Panel>

        <PlanScores plan={plan} />
        {notes.length > 0 && (
          <Panel title="Notes" meta={`${notes.length} written`} flush>
            <ul className="divide-y divide-line">
              {notes.map((note, index) => (
                <li key={index} className="px-4 nav:px-5 py-3">
                  <span className="block text-sm text-ink-3">
                    {formatDate(note.at)}
                    {note.task && `, ${note.task}`}
                  </span>
                  <span className="block whitespace-pre-wrap break-words">{note.text}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </div>
  )
}

function Row({
  name,
  hint,
  done,
  total,
}: {
  name: React.ReactNode
  hint?: string
  done: number
  total: number
}) {
  return (
    <li className="flex items-center gap-3 px-4 nav:px-5 py-2.5">
      <span className="flex-1 min-w-0 flex items-baseline gap-x-3 flex-wrap">
        <span className="text-ink">{name}</span>
        {hint && <span className="text-sm text-ink-3">{hint}</span>}
      </span>
      <Progress done={done} total={total} />
    </li>
  )
}
