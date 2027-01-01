'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Board from '@/components/Board'
import Button from '@/components/Button'
import { MarkCount } from '@/components/GameTable'
import { LoadError } from '@/components/PageShell'
import { RatingChart } from '@/components/RatingPanel'
import { FocusText } from '@/components/PlanFocusNote'
import Panel from '@/components/Section'
import { LINK } from '@/components/ui'
import { Delta, Result } from '@/components/ui/Figures'
import Icon from '@/components/ui/Icon'
import PageHeader from '@/components/ui/PageHeader'
import { EmptyState, Skeleton } from '@/components/ui/States'
import { userMoveCount } from '@/lib/clocks'
import { DEFAULT_FILTERS, writeFilters, type Filters } from '@/lib/dashboard-filters'
import { chessDayKey, formatLongDay, keyToDate, startOfDay } from '@/lib/days'
import { buildDrillCards, dealCard, inRecordState, matchesRecord, type RecordState } from '@/lib/drill'
import { getPatterns, getPlans, getRatingHistory } from '@/lib/firestore'
import { sinceTimestamp } from '@/lib/game-filters'
import { withFrom } from '@/lib/nav'
import { dueCards } from '@/lib/internalise'
import { focusOf, resolveDay, taskComplete, taskMissed, templateFor, todayPosition } from '@/lib/plan'
import { historyRange, seriesInRange, type RatingHistory } from '@/lib/rating-history'
import { poolKey } from '@/lib/ratings'
import { reviewQueue } from '@/lib/review'
import { scopeGames } from '@/lib/scope'
import { openSync, useSyncCount } from '@/lib/synced'
import { endingWord } from '@/lib/termination'
import { useSlice } from '@/lib/use-slice'
import type { GameRecord, PatternRecord, StudyPlan } from '@/types/chess'

/** What Home deals from: recent games, and the positions still to learn in them. */
const RECENT: Filters = { ...DEFAULT_FILTERS, since: '3m' }
const TO_LEARN: RecordState[] = ['new', 'missed']
const PRACTICE = `/learn${writeFilters(RECENT)}&record=${TO_LEARN.join(',')}`

const RESULT_WORD = { win: 'won', draw: 'drawn', loss: 'lost' }

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`

function greeting(now: number): string {
  const hour = new Date(now).getHours()
  return hour >= 5 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 18 ? 'Good afternoon' : 'Good evening'
}

/** "Your last game was 5 days ago.", counted in chess days. */
function lastGameLine(games: GameRecord[], now: number): string {
  const last = Math.max(...games.map(game => game.playedAt))
  const days = Math.round((keyToDate(chessDayKey(now)) - keyToDate(chessDayKey(last))) / 86_400_000)
  return `Your last game was ${days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}.`
}

function RatingCard({ history, games, now }: { history: RatingHistory; games: GameRecord[]; now: number }) {
  const known = historyRange(history)
  if (!known) return null
  const from = Math.max(startOfDay(sinceTimestamp('3m', new Date(now)) ?? 0), known.from)
  const played = (id: string) => games.filter(game => poolKey(game) === id).length
  // the rating you play most, and only one that has moved in the window
  const shown = seriesInRange(history, from, known.to)
    .filter(series => series.points.length > 0)
    .sort((a, b) => played(b.pool.id) - played(a.pool.id))[0]
  if (!shown) return null
  const name = shown.pool.timeClass ?? shown.pool.label
  return (
    <Panel
      title={`${name[0].toUpperCase()}${name.slice(1)} rating`}
      actions={
        <Link href="/dashboard" className={LINK}>
          Dashboard
        </Link>
      }
    >
      <div className="flex items-baseline gap-2.5">
        <span className="text-2xl font-semibold text-ink">{shown.last}</span>
        {shown.change !== null && <Delta value={shown.change} className="font-semibold" />}
        <span className="text-sm text-ink-3">in 3 months</span>
      </div>
      <RatingChart series={shown} from={from} to={known.to} />
    </Panel>
  )
}

function PlanCard({ plans, now }: { plans: StudyPlan[]; now: number }) {
  const today = plans.flatMap(plan => {
    const at = todayPosition(plan, now)
    return at ? [{ plan, at }] : []
  })[0]
  if (!today) return null
  const { plan, at } = today
  const { tasks } = resolveDay(plan.weeks[at.week].days[at.day], templateFor(plan, at.day, at.week))
  if (tasks.length === 0) return null
  return (
    <Panel
      flush
      title="Today in your plan"
      actions={
        <Link href={withFrom(`/plans/${plan.id}`, '/')} className={LINK}>
          Open plan
        </Link>
      }
    >
      <ul className="divide-y divide-line">
        {focusOf(plan, at.week).map((focus, index) => (
          <li key={`focus-${index}`} className="px-4 nav:px-5 py-3 text-sm text-ink-2">
            <FocusText focus={focus} books={plan.references} />
          </li>
        ))}
        {tasks.map((task, index) => {
          const done = taskComplete(task)
          return (
            <li key={index} className="flex items-center gap-3 px-4 nav:px-5 py-3">
              {done ? (
                <Icon name="check" size="w-[18px] h-[18px]" className="text-win" />
              ) : taskMissed(task) ? (
                <Icon name="close" size="w-[18px] h-[18px]" className="text-loss" />
              ) : (
                <span aria-hidden="true" className="w-[18px] h-[18px] shrink-0 rounded-tag border-[1.5px] border-line-strong" />
              )}
              <span className={`flex-1 min-w-0 ${done ? 'text-ink-3' : 'text-ink'}`}>{task.text}</span>
              <span className="text-sm whitespace-nowrap">
                {taskMissed(task) && task.done === 0 ? 'Not done' : `${task.done} of ${task.target}`}
              </span>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

function PatternsCard({ patterns, now }: { patterns: PatternRecord[]; now: number }) {
  const due = dueCards(patterns, now)
  if (due.length === 0) return null
  const names = [...new Set(due.map(card => card.patternName))]
  return (
    <Panel>
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-ink">{plural(due.length, 'pattern question')} due</div>
          <div className="text-sm text-ink-3">
            {names[0]}
            {names.length > 1 && ` and ${plural(names.length - 1, 'other')}`}
          </div>
        </div>
        <Button kind="default" href="/learn?drill=internalise">
          Internalise
        </Button>
      </div>
    </Panel>
  )
}

/** What to do next: positions to practise, games to review, today's plan and what is due. */
export default function HomeToday({ userId }: { userId: string }) {
  const { games, tree, positionKeys, routeOf, error, reload } = useSlice(userId)
  const synced = useSyncCount()
  // read once, so the page does not move under you while it is open
  const [now] = useState(() => Date.now())
  const [side, setSide] = useState<{ plans: StudyPlan[]; patterns: PatternRecord[]; history: RatingHistory } | null>(
    null,
  )

  useEffect(() => {
    let live = true
    // each on its own: a card that cannot be read is left out, not the page
    Promise.all([
      getPlans(userId).catch(() => []),
      getPatterns(userId, { fresh: false }).catch(() => []),
      getRatingHistory(userId).catch(() => ({})),
    ]).then(([plans, patterns, history]) => {
      if (live) setSide({ plans, patterns, history })
    })
    return () => {
      live = false
    }
  }, [userId, synced])

  const recent = useMemo(
    () => scopeGames(games ?? [], tree, positionKeys, RECENT),
    [games, tree, positionKeys],
  )
  const cards = useMemo(
    () => buildDrillCards(recent).filter(card => matchesRecord(card.stat, TO_LEARN)),
    [recent],
  )
  const preview = useMemo(() => {
    const first = cards[0]
    return first ? dealCard(first, recent.find(game => game.id === first.gameId)) : null
  }, [cards, recent])
  const waiting = useMemo(() => reviewQueue(recent), [recent])
  const missed = cards.filter(card => inRecordState(card.stat, 'missed')).length

  return (
    <>
      <PageHeader
        title={greeting(now)}
        sub={`${formatLongDay(now)}. ${games && games.length > 0 ? lastGameLine(games, now) : ''}`}
      />
      {error ? (
        <LoadError message={error} onRetry={reload} />
      ) : games === null ? (
        <Skeleton rows={6} />
      ) : games.length === 0 ? (
        <Panel>
          <EmptyState
            title="Bring in your games"
            action={
              <>
                <Button onClick={openSync}>Sync games</Button>
                <Button kind="default" href="/settings">
                  Add your usernames
                </Button>
              </>
            }
          >
            Add your Chess.com or Lichess username in Settings, then sync. Games you played over the board can be
            imported there too.
          </EmptyState>
        </Panel>
      ) : (
        <div className="grid gap-4 nav:grid-cols-[minmax(0,1fr)_380px] items-start">
          <div className="flex flex-col gap-4 min-w-0">
            {cards.length > 0 && (
              <section className="bg-surface border border-line rounded-card grid sm:grid-cols-2">
                {preview && (
                  <div className="p-5">
                    <Board fen={preview.fen} orientation={preview.color} />
                  </div>
                )}
                <div className="p-6 max-sm:pt-0 flex flex-col items-start justify-center gap-4">
                  <div className="flex flex-col gap-2">
                    <h2 className="text-lg font-semibold text-ink">{plural(cards.length, 'position')} to practise</h2>
                    <p>
                      From mistakes in your last 3 months, {plural(recent.length, 'game')}.
                      {missed > 0 && ` You got ${missed} of them wrong last time.`}
                    </p>
                  </div>
                  <Button size="lg" href={`${PRACTICE}&start=1`}>
                    Start practising
                  </Button>
                  <Link href={PRACTICE} className={LINK}>
                    Choose different positions
                  </Link>
                </div>
              </section>
            )}

            {waiting.length > 0 && (
              <Panel
                flush
                title="Games to review"
                actions={
                  <Link href="/games?since=3m&show=review" className={LINK}>
                    See all {waiting.length}
                  </Link>
                }
              >
                <ul className="divide-y divide-line">
                  {waiting.slice(0, 3).map(game => (
                    <li key={game.id} className="flex items-center gap-3 px-4 nav:px-5 py-3">
                      <Result result={game.result} />
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-ink">
                          {game.opponent} <span className="text-sm font-normal text-ink-3">{game.opponentRating}</span>
                        </div>
                        <div className="text-sm text-ink-3 truncate">
                          {[
                            routeOf(game).at(-1)?.name ?? game.openingName,
                            `${RESULT_WORD[game.result]} at move ${userMoveCount(game)}`,
                            endingWord(game),
                          ]
                            .filter(Boolean)
                            .join(', ')}
                        </div>
                      </div>
                      <span className="text-sm flex gap-3 max-nav:hidden">
                        <MarkCount mark="??" count={game.analysis?.blunders ?? 0} />
                        <MarkCount mark="?" count={game.analysis?.mistakes ?? 0} />
                      </span>
                      <Button kind="default" href={withFrom(`/games/${game.id}`, '/')}>
                        Review
                      </Button>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

            {cards.length === 0 && waiting.length === 0 && (
              <Panel>
                <EmptyState
                  title="Nothing waiting for you"
                  action={
                    <Button kind="default" href="/games">
                      Your games
                    </Button>
                  }
                >
                  Analyse a recent game and the moves worth practising turn up here.
                </EmptyState>
              </Panel>
            )}
          </div>

          <div className="flex flex-col gap-4 min-w-0">
            {side && (
              <>
                <RatingCard history={side.history} games={recent} now={now} />
                <PlanCard plans={side.plans} now={now} />
                <PatternsCard patterns={side.patterns} now={now} />
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
