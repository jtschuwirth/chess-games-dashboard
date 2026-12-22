'use client'

import { useEffect, useState } from 'react'
import Chip from '@/components/Chip'
import PageShell, { errorText } from '@/components/PageShell'
import PlanForm from '@/components/PlanForm'
import { getPlans, savePlan } from '@/lib/firestore'
import { buildPlan, planProgress, planRange, todayPosition, weekLabel } from '@/lib/plan'
import type { StudyPlan } from '@/types/chess'
import Button from '@/components/Button'
import { Progress } from '@/components/ui/Figures'
import Library, { List, ListRow } from '@/components/ui/Library'
import Tag from '@/components/ui/Tag'
import { dayKey } from '@/lib/days'

type State = 'running' | 'ahead' | 'over'
const STATE_LABEL: Record<State, string> = { running: 'Running', ahead: 'Not started', over: 'Finished' }

function PlansBody({ userId }: { userId: string }) {
  const [plans, setPlans] = useState<StudyPlan[] | null>(null)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<State | null>(null)
  const [mountedAt] = useState(() => Date.now())

  useEffect(() => {
    let live = true

    getPlans(userId)
      .then(loaded => {
        if (!live) return
        setPlans(loaded)
        setError(null)
      })
      .catch(caught => {
        if (!live) return
        setError(errorText(caught, 'Could not load your plans.'))
      })

    return () => {
      live = false
    }
  }, [userId, reload])

  async function create(plan: ReturnType<typeof buildPlan>) {
    setBusy(true)
    try {
      const id = await savePlan(userId, plan)
      setPlans(prev => [{ ...plan, id }, ...(prev ?? [])])
      setAdding(false)
      setError(null)
    } catch (caught) {
      setError(errorText(caught, 'Could not save that plan.'))
    } finally {
      setBusy(false)
    }
  }

  const list = plans ?? []
  const states = new Map(
    list.map(plan => {
      const days = plan.weeks.reduce((sum, week) => sum + week.days.length, 0)
      const state: State = todayPosition(plan)
        ? 'running'
        : days === 0 || dayKey(plan.startDate) > dayKey(mountedAt)
          ? 'ahead'
          : 'over'
      return [plan.id, state]
    }),
  )
  const needle = text.trim().toLowerCase()
  const shown = list.filter(
    plan => (!picked || states.get(plan.id) === picked) && plan.name.toLowerCase().includes(needle),
  )

  return (
    <Library
      title="Plans"
      sub="Weeks of practice, with the games you played beside them."
      actions={
        <Button icon="plus" onClick={() => setAdding(true)}>
          New plan
        </Button>
      }
      search={{ value: text, onChange: setText, placeholder: 'Plan name' }}
      filters={(Object.keys(STATE_LABEL) as State[]).map(state => {
        const count = list.filter(plan => states.get(plan.id) === state).length
        return (
          <Chip
            key={state}
            active={picked === state}
            disabled={picked !== state && count === 0}
            count={count}
            onClick={() => setPicked(current => (current === state ? null : state))}
          >
            {STATE_LABEL[state]}
          </Chip>
        )
      })}
      error={adding ? null : error}
      onRetry={() => setReload(n => n + 1)}
      loading={plans === null}
      count={list.length}
      shown={shown.length}
      onClear={() => {
        setText('')
        setPicked(null)
      }}
      empty={{ title: 'No plans yet', text: 'Write down what you are working through, week by week.' }}
      before={adding && <PlanForm busy={busy} error={error} onCreate={create} onClose={() => setAdding(false)} />}
    >
      <List>
        {shown.map(plan => {
          const { done, total } = planProgress(plan)
          const today = todayPosition(plan)
          return (
            <ListRow
              key={plan.id}
              href={`/plans/${plan.id}`}
              title={plan.name}
              tags={
                today && (
                  <Tag tone="win">
                    {weekLabel(plan.weeks[today.week], today.week)}, day {today.day + 1}
                  </Tag>
                )
              }
              sub={`${planRange(plan)}, ${plan.weeks.length} week${plan.weeks.length === 1 ? '' : 's'}`}
            >
              {states.get(plan.id) === 'ahead' && done === 0 ? (
                <span className="text-sm text-ink-3 whitespace-nowrap">Not started</span>
              ) : (
                <Progress done={done} total={total} />
              )}
            </ListRow>
          )
        })}
      </List>
    </Library>
  )
}

export default function PlansPage() {
  return (
    <PageShell title="Plans" header={false}>
      {user => <PlansBody userId={user.uid} />}
    </PageShell>
  )
}
