'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Board from '@/components/Board'
import OpeningExits from '@/components/OpeningExits'
import Button from '@/components/Button'
import { MarkCount } from '@/components/GameTable'
import { LoadError, errorText } from '@/components/PageShell'
import { RatingChart } from '@/components/RatingPanel'
import { FocusText } from '@/components/PlanFocusNote'
import Panel from '@/components/Section'
import { LINK } from '@/components/ui'
import { Delta, Result } from '@/components/ui/Figures'
import Icon from '@/components/ui/Icon'
import Menu from '@/components/ui/Menu'
import PageHeader from '@/components/ui/PageHeader'
import { EmptyState, Skeleton } from '@/components/ui/States'
import { userMoveCount } from '@/lib/clocks'
import { DEFAULT_FILTERS, readFilters, writeFilters, type Filters } from '@/lib/dashboard-filters'
import { chessDayKey, formatLongDay, keyToDate, startOfDay } from '@/lib/days'
import { buildDrillCards, dealCard, inRecordState, matchesDrill, matchesRecord, readRecordFilter } from '@/lib/drill'
import { getHomeFilters, getPatterns, getPlans, getRatingHistory, saveHomeFilter } from '@/lib/firestore'
import { sinceTimestamp } from '@/lib/game-filters'
import { readMoveFilter } from '@/lib/mistakes'
import { withFrom } from '@/lib/nav'
import { dueCards } from '@/lib/internalise'
import { focusOf, resolveDay, taskComplete, taskMissed, templateFor, todayPosition } from '@/lib/plan'
import { historyRange, seriesInRange, type RatingHistory } from '@/lib/rating-history'
import { poolKey } from '@/lib/ratings'
import { openExits } from '@/lib/repertoire'
import { reviewQueue } from '@/lib/review'
import { ofGames, type SavedFilter } from '@/lib/saved-filters'
import { scopeGames } from '@/lib/scope'
import { openSync, useSyncCount } from '@/lib/synced'
import { endingWord } from '@/lib/termination'
import { useBookReadings, useRepertoire } from '@/lib/use-repertoire'
import { useSlice } from '@/lib/use-slice'
import type { GameRecord, PatternRecord, StudyPlan } from '@/types/chess'

/** What Home reads, and what it deals until you pick a filter of yours: the positions still to learn. */
const RECENT: Filters = { ...DEFAULT_FILTERS, since: '3m' }
const TO_LEARN = `${writeFilters(RECENT).slice(1)}&record=new,missed`
const OWN_NAME = 'Last 3 months'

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

/** The positions a filter finds, to start on. It is one you saved, or Home's own. */
function PositionsCard({
  cards,
  games,
  query,
  saved,
  chosen,
  error,
  onPick,
}: {
  cards: ReturnType<typeof buildDrillCards>
  /** The games they were looked for in. */
  games: GameRecord[]
  query: string
  saved: SavedFilter[]
  chosen: SavedFilter | undefined
  error: string | null
  onPick: (id: string | null) => void
}) {
  const preview = useMemo(() => {
    const first = cards[0]
    return first ? dealCard(first, games.find(game => game.id === first.gameId)) : null
  }, [cards, games])
  const missed = cards.filter(card => inRecordState(card.stat, 'missed')).length

  return (
    <section className={`bg-surface border border-line rounded-card grid ${preview ? 'sm:grid-cols-2' : ''}`}>
      {preview && (
        <div className="p-5">
          <Board fen={preview.fen} orientation={preview.color} />
        </div>
      )}
      <div className={`p-6 flex flex-col items-start justify-center gap-4 ${preview ? 'max-sm:pt-0' : ''}`}>
        {saved.length > 0 && (
          <Menu label="From" value={chosen?.name ?? OWN_NAME} set={chosen !== undefined}>
            {close => (
              <div className="flex flex-col -m-2">
                {[{ id: null, name: OWN_NAME }, ...saved].map(one => (
                  <button
                    key={one.id}
                    type="button"
                    aria-pressed={one.id === (chosen?.id ?? null)}
                    onClick={() => {
                      onPick(one.id)
                      close()
                    }}
                    className={`px-2.5 py-2 rounded-control text-left text-sm ${
                      one.id === (chosen?.id ?? null) ? 'bg-fill-you text-you' : 'hover:bg-raised hover:text-ink'
                    }`}
                  >
                    {one.name}
                  </button>
                ))}
              </div>
            )}
          </Menu>
        )}
        {error && <p className="text-sm text-loss">{error}</p>}
        <div className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold text-ink">{plural(cards.length, 'position')} to practise</h2>
          <p>
            {chosen
              ? `From your filter, in ${plural(games.length, 'game')}.`
              : `From mistakes in your last 3 months, ${plural(games.length, 'game')}.`}
            {missed > 0 && ` You got ${missed} of them wrong last time.`}
          </p>
        </div>
        {cards.length > 0 && (
          <Button size="lg" href={`/learn?${query}&start=1`}>
            Start practising
          </Button>
        )}
        <Link href={`/learn?${query}`} className={LINK}>
          Choose different positions
        </Link>
      </div>
    </section>
  )
}

/** What to do next: positions to practise, openings and games to review, today's plan and what is due. */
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

  /** Null until it is read, so the card does not open on one set and turn into another. */
  const [home, setHome] = useState<{ saved: SavedFilter[]; picked: string | null } | null>(null)
  const [homeError, setHomeError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    getHomeFilters(userId)
      .catch(() => ({ saved: [], picked: null }))
      .then(found => live && setHome({ ...found, saved: found.saved.filter(ofGames) }))
    return () => {
      live = false
    }
  }, [userId])
  // one deleted since is not found, and Home is back on its own
  const chosen = home?.saved.find(one => one.id === home.picked)
  const query = chosen?.query ?? TO_LEARN
  const asked = useMemo(
    () => scopeGames(games ?? [], tree, positionKeys, readFilters(new URLSearchParams(query))),
    [games, tree, positionKeys, query],
  )
  const cards = useMemo(() => {
    const params = new URLSearchParams(query)
    const moves = readMoveFilter(params)
    const record = readRecordFilter(params)
    return buildDrillCards(asked).filter(card => matchesRecord(card.stat, record) && matchesDrill(card, moves))
  }, [asked, query])

  /** Shows the pick at once, and takes it back if it could not be kept. */
  async function pickFilter(picked: string | null) {
    const before = home
    setHome(current => current && { ...current, picked })
    try {
      await saveHomeFilter(userId, picked)
      setHomeError(null)
    } catch (caught) {
      setHome(before)
      setHomeError(errorText(caught, 'That could not be saved.'))
    }
  }

  const waiting = useMemo(() => reviewQueue(recent), [recent])
  const repertoire = useRepertoire(userId)
  const readings = useBookReadings(repertoire, recent, positionKeys)
  const exits = useMemo(
    () => (repertoire ? openExits(repertoire, recent, readings) : []),
    [repertoire, recent, readings],
  )

  return (
    <>
      <PageHeader
        title={greeting(now)}
        sub={`${formatLongDay(now)}. ${games && games.length > 0 ? lastGameLine(games, now) : ''}`}
        actions={
          games !== null &&
          games.length > 0 && (
            <Button kind="default" icon="sync" onClick={openSync}>
              Get new games
            </Button>
          )
        }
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
            {!home ? (
              <Skeleton rows={4} />
            ) : (
              // with filters of yours an empty one still shows, or there would be nowhere to pick another
              (cards.length > 0 || home.saved.length > 0) && (
                <PositionsCard
                  cards={cards}
                  games={asked}
                  query={query}
                  saved={home.saved}
                  chosen={chosen}
                  error={homeError}
                  onPick={pickFilter}
                />
              )
            )}

            {exits.length > 0 && (
              <Panel
                flush
                title="Openings to review"
                actions={
                  <Link href="/openings/mistakes?since=3m" className={LINK}>
                    See all {exits.length}
                  </Link>
                }
              >
                <OpeningExits exits={exits.slice(0, 5)} routeOf={routeOf} from="/" />
              </Panel>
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

            {home?.saved.length === 0 && cards.length === 0 && exits.length === 0 && waiting.length === 0 && (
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
