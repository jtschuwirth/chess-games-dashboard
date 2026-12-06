'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useAnalysisQueue } from '@/components/AnalyseButton'
import GameRow from '@/components/GameRow'
import PageShell, { LoadError, Spinner, errorText } from '@/components/PageShell'
import ClockPanel from '@/components/ClockPanel'
import EloPanel, { type EloRow, type PoolChoice } from '@/components/EloPanel'
import RatingPanel from '@/components/RatingPanel'
import Panel from '@/components/Section'
import FilterPanel from '@/components/FilterPanel'
import StatBlockCard from '@/components/StatBlockCard'
import ShapePanel from '@/components/ShapePanel'
import SyncPanel from '@/components/SyncPanel'
import ThinkPanel from '@/components/ThinkPanel'
import VariationTable, { type VariationRow } from '@/components/VariationTable'
import { onAnalysed, stopAll } from '@/lib/analysis-queue'
import { getGames, getOpenings, getProfile, getRatingHistory } from '@/lib/firestore'
import { sinceTimestamp } from '@/lib/game-filters'
import type { RatingHistory } from '@/lib/rating-history'
import {
  buildOpeningTree,
  departedTo,
  findPath,
  flattenTree,
  formatMoves,
  gameMatchesNode,
  openingLabel,
  openingRoute,
  routeSteps,
  subvariationBucket,
  type OpeningNode,
  type RouteStep,
} from '@/lib/opening'
import { arrivalCounts, positionKeyMap, scopeGames } from '@/lib/scope'
import { withFrom } from '@/lib/nav'
import {
  ALL_OPENINGS,
  UNCLASSIFIED_OPENING,
  readFilters,
  writeFilters,
  type Filters,
} from '@/lib/dashboard-filters'
import { computeClockStats, computePhases, controlsByClass, timeControlsIn } from '@/lib/clocks'
import {
  eloByPool,
  eloTally,
  formatDelta,
  poolColumns,
  ratingChanges,
  ratingPool,
} from '@/lib/rating-change'
import { computeSplit, computeStats } from '@/lib/stats'
import {
  COLOR_LABEL,
  SOURCE_LABEL,
  type GameRecord,
  type OpeningLine,
  type UserProfile,
} from '@/types/chess'

/** Built once: the names are a table, not a reading of the games. */
const PAGE_SIZE = 50

/** Blunders per analysed game, or null when none of them have been analysed. */
function blunderRate(games: GameRecord[]): number | null {
  const analysed = games.filter(game => game.analysis)
  if (analysed.length === 0) return null

  const blunders = analysed.reduce((sum, game) => sum + (game.analysis?.blunders ?? 0), 0)
  return Math.round((blunders / analysed.length) * 100) / 100
}

function DashboardBody({ userId }: { userId: string }) {
  const [games, setGames] = useState<GameRecord[] | null>(null)
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [history, setHistory] = useState<RatingHistory>({})
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const searchParams = useSearchParams()
  const [filters, setFilters] = useState<Filters>(() => readFilters(searchParams))
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const { opening, endedIn, shape } = filters

  /** Mirror the filters into the address bar so a reload — or a shared link — restores the view. */
  useEffect(() => {
    window.history.replaceState(null, '', window.location.pathname + writeFilters(filters))
  }, [filters])

  const patch = useCallback((changes: Partial<Filters>) => {
    setFilters(prev => ({ ...prev, ...changes }))
    setLimit(PAGE_SIZE)
  }, [])

  /** State only moves in the callbacks: setting it synchronously here would cascade. */
  const load = useCallback(
    (options?: { fresh: true }) =>
      Promise.all([
        getGames(userId, options),
        getOpenings(userId, options),
        getRatingHistory(userId, options),
        // the sync panel lives here now, and it needs to know which accounts are linked
        getProfile(userId, options),
      ])
        .then(([loadedGames, loadedOpenings, loadedHistory, loadedProfile]) => {
          setGames(loadedGames)
          setOpenings(loadedOpenings)
          setHistory(loadedHistory)
          setProfile(loadedProfile)
          setLoadError(null)
        })
        .catch(caught => {
          setLoadError(errorText(caught, 'Could not load your games from Firestore.'))
        }),
    [userId],
  )

  useEffect(() => {
    load()
  }, [load])

  /**
   * Games the queue finishes land in the list without a reload.
   *
   * The queue hands over the analysis and the game id rather than a whole record,
   * because the record it was holding is minutes old by then — long enough for a review
   * to have been written on it. Merging onto the current one is this page's job, the
   * same as every other edit here.
   */
  useEffect(
    () =>
      onAnalysed(({ gameId, analysis, annotatedPgn }) =>
        setGames(prev =>
          (prev ?? []).map(game =>
            game.id === gameId ? { ...game, analysis, annotatedPgn } : game,
          ),
        ),
      ),
    [],
  )

  const queue = useAnalysisQueue()
  /** Everything the queue still has to do, the game in progress included. */
  const queueSize = (queue.active ? 1 : 0) + queue.waiting.length

  /** Reads come from the local cache; this bills a server read to pick up other devices. */
  async function refresh() {
    setRefreshing(true)
    try {
      await load({ fresh: true })
    } finally {
      setRefreshing(false)
    }
  }

  /** Every position each game passed through, so switching variations is instant. */
  const positionKeys = useMemo(() => positionKeyMap(games ?? []), [games])

  /** Only offer controls the user has actually played. */
  const availableControls = useMemo(() => timeControlsIn(games ?? []), [games])

  const tree = useMemo(() => buildOpeningTree(openings), [openings])
  const allNodes = useMemo(() => flattenTree(tree), [tree])
  const unclassifiedView = opening === UNCLASSIFIED_OPENING
  const path = useMemo(
    () =>
      opening === ALL_OPENINGS || opening === UNCLASSIFIED_OPENING
        ? []
        : findPath(tree, opening),
    [tree, opening],
  )
  const current = path.length > 0 ? path[path.length - 1] : null
  const parent = path.length > 1 ? path[path.length - 2] : null

  /**
   * Every game passing the filters and the selected variation. `scopeGames` is shared
   * with the game view, so walking from a game back to this list cannot drift.
   */
  const scoped = useMemo(
    () => scopeGames(games ?? [], tree, positionKeys, filters),
    [games, tree, positionKeys, filters],
  )
  /** The Arrival chips' counts — null, and the row hidden, until a line is picked. */
  const arrivals = useMemo(
    () => arrivalCounts(games ?? [], tree, positionKeys, filters),
    [games, tree, positionKeys, filters],
  )


  /** The game view, carrying the filters so its Back link restores this exact slice. */
  const search = useMemo(() => writeFilters(filters), [filters])

  const hrefFor = useCallback(
    (game: GameRecord) => withFrom(`/games/${game.id}${search}`, '/dashboard'),
    [search],
  )

  /** Every game's rating change, over all the games: a derived one needs its predecessor. */
  const changes = useMemo(() => ratingChanges(games ?? []), [games])
  /** The one site and class the slice covers, which is when its rating adds up. */
  const pool = useMemo(() => ratingPool(scoped), [scoped])
  const eloTotal = useMemo(
    () => (pool ? eloTally(scoped, changes) : null),
    [pool, scoped, changes],
  )

  /** One Elo column per pool in the slice, so blitz and rapid sit side by side. */
  const columns = useMemo(() => poolColumns(scoped, changes), [scoped, changes])

  const split = useMemo(() => computeSplit(scoped), [scoped])
  const clock = useMemo(() => computeClockStats(scoped), [scoped])
  const phases = useMemo(() => computePhases(scoped), [scoped])

  /** How each visible game got where it got, computed only for the rendered slice. */
  const routesByGame = useMemo(() => {
    const map = new Map<string, RouteStep[]>()
    for (const game of scoped.slice(0, limit)) {
      const steps = routeSteps(openingRoute(tree, game, positionKeys.get(game.id) ?? new Map()))
      if (steps.length > 0) map.set(game.id, steps)
    }
    return map
  }, [scoped, limit, tree, positionKeys])

  /** One row per sub-variation of the current selection, or per top-level opening. */
  const breakdown = useMemo(() => {
    if (unclassifiedView) return []

    /*
      A line with no saved sub-variations used to return nothing at all, which is the one
      place the departures matter most: it is precisely the leaf of your repertoire where
      the question "so where did these games go" has no other way to be asked. The table
      is built whatever the children are, and returns empty only when there is genuinely
      no row to draw.
    */
    const children = current ? current.children : tree

    const claimed = new Set<string>()
    const rows: VariationRow[] = children.map(node => {
      const matching = scoped.filter(game =>
        gameMatchesNode(game, positionKeys.get(game.id) ?? new Map(), node),
      )
      for (const game of matching) claimed.add(game.id)
      const matchingClock = computeClockStats(matching)

      return {
        key: node.opening.id,
        name: openingLabel(node.opening),
        note: formatMoves(node.opening.moves),
        stats: computeStats(matching),
        think: matchingClock.medianPerMove,
        blundersPerGame: blunderRate(matching),
        elo: eloByPool(matching, changes, columns),
        onSelect: () => patch({ opening: node.opening.id }),
      }
    })

    rows.sort((a, b) => b.stats.total - a.stats.total)

    const rest = scoped.filter(game => !claimed.has(game.id))

    /*
      The rest are not one bucket. A game that reached this line and no saved
      sub-variation under it usually went *somewhere* — it transposed into another saved
      line — and that is the most interesting thing about it, not the least. Swept into
      **Other lines** it read as "nothing more is known", when the destination is a saved
      line with its own page and its own sub-variations, which is the next question
      rather than the end of this one.

      So the departures are rows of their own, named after where the games went and
      marked with the `→` the route already uses for a transposition. Pressing one goes
      to that line **with the Arrived filter set to `transposed`**, which is where these
      games are: they did not play its move order, they arrived from here.
    */
    const left = new Map<string, { node: OpeningNode; games: GameRecord[] }>()
    const stayed: GameRecord[] = []

    for (const game of rest) {
      const to = current
        ? departedTo(tree, current, game, positionKeys.get(game.id) ?? new Map())
        : null

      if (!to) {
        stayed.push(game)
        continue
      }

      const entry = left.get(to.opening.id) ?? { node: to, games: [] }
      entry.games.push(game)
      left.set(to.opening.id, entry)
    }

    const departures: VariationRow[] = [...left.values()].map(({ node, games }) => ({
      key: `to:${node.opening.id}`,
      // the one glyph that already means this, so a row here and a game row agree
      name: `→ ${openingLabel(node.opening)}`,
      note: `Transposed out of ${openingLabel(current!.opening)}`,
      stats: computeStats(games),
      think: computeClockStats(games).medianPerMove,
      blundersPerGame: blunderRate(games),
      elo: eloByPool(games, changes, columns),
      onSelect: () => patch({ opening: node.opening.id, arrival: 'transposed' }),
    }))

    departures.sort((a, b) => b.stats.total - a.stats.total)
    rows.push(...departures)

    if (stayed.length > 0) {
      const restClock = computeClockStats(stayed)
      rows.push({
        key: 'unclassified',
        name: current ? 'Other lines' : 'Not in a saved opening',
        note: current
          ? 'Reached ' + openingLabel(current.opening) + ' and no other saved line'
          : undefined,
        stats: computeStats(stayed),
        think: restClock.medianPerMove,
        blundersPerGame: blunderRate(stayed),
        elo: eloByPool(stayed, changes, columns),
        onSelect: current ? undefined : () => patch({ opening: UNCLASSIFIED_OPENING }),
      })
    }

    return rows
  }, [scoped, current, tree, positionKeys, patch, unclassifiedView, columns, changes])

  /**
   * Each game one level inside the branch it belongs to, seen from the selection — the
   * breakdown table's rows, opened up by one — placed by the line it ended in rather than
   * the move order it took, so transpositions into one line are one row.
   */
  const eloRows = useMemo<EloRow[]>(() => {
    if (!pool) return []

    const selection = path
    const byLine = new Map<
      string,
      { chain: OpeningNode[]; rest: boolean; transposed: number; games: GameRecord[] }
    >()

    for (const game of scoped) {
      const arrivals = openingRoute(tree, game, positionKeys.get(game.id) ?? new Map())
      const bucket = subvariationBucket(tree, selection, arrivals)
      const key = bucket
        ? bucket.chain.map(node => node.opening.id).join('>') + (bucket.rest ? ':rest' : '')
        : 'none'
      const entry = byLine.get(key) ?? {
        chain: bucket?.chain ?? [],
        rest: bucket?.rest ?? false,
        transposed: 0,
        games: [],
      }
      if (bucket?.transposed) entry.transposed++
      entry.games.push(game)
      byLine.set(key, entry)
    }

    const rows: EloRow[] = [...byLine.entries()].map(([key, entry]) => {
      const { chain } = entry
      const node = chain.length > 0 ? chain[chain.length - 1] : null
      const names = chain.slice(selection.length).map(entry => entry.opening.name)
      return {
        key,
        lead: (chain.length > 0 ? chain : selection)
          .slice(0, selection.length)
          .map(entry => entry.opening.name),
        names:
          names.length > 0
            ? names
            : [current ? 'no saved line under it' : 'Not in a saved opening'],
        color: (chain.length > 0 ? chain : selection).find(entry => entry.opening.color !== 'any')
          ?.opening.color,
        rest: entry.rest,
        transposed: entry.transposed,
        moves: node ? formatMoves(node.opening.moves) : undefined,
        tally: eloTally(entry.games, changes),
        onSelect: node
          ? () => patch({ opening: node.opening.id, arrival: null })
          : current
            ? undefined
            : () => patch({ opening: UNCLASSIFIED_OPENING, arrival: null }),
      }
    })

    return rows.sort((a, b) => a.tally.net - b.tally.net || b.tally.counted - a.tally.counted)
  }, [pool, scoped, tree, positionKeys, changes, patch, path, current])

  /** What the sum could not count, said once, with what would fix it. */
  const eloNote = useMemo(() => {
    if (!pool || !eloTotal) return null
    const missing = eloTotal.games - eloTotal.counted
    if (missing === 0) return null
    const games = `${missing} game${missing === 1 ? '' : 's'}`
    if (pool.source === 'lichess') return `${games} synced before the change was kept — sync Lichess again to count them`
    if (pool.source === 'upload') return `${games} with no rating change entered — set it on the game`
    return `${games} with no earlier game in the pool to measure from`
  }, [pool, eloTotal])

  /** The presses that get to one pool, when the slice spans several. */
  const poolChoices = useMemo(() => {
    const sources = [...new Set(scoped.map(game => game.source))]
    const sites: PoolChoice[] = sources.map(source => ({
      key: source,
      label: SOURCE_LABEL[source],
      onPick: () => patch({ source }),
    }))
    const present = new Set(scoped.map(game => game.timeClass))
    const classes: PoolChoice[] = controlsByClass(availableControls)
      .filter(group => present.has(group.timeClass))
      .map(group => ({
        key: group.timeClass,
        label: group.timeClass,
        onPick: () => patch({ timeControls: group.controls.map(control => control.key) }),
      }))
    return { sites, classes }
  }, [scoped, availableControls, patch])

  if (loadError) {
    return (
      <LoadError
        message={loadError}
        onRetry={() => {
          setLoadError(null)
          load({ fresh: true })
        }}
      />
    )
  }

  if (games === null) {
    return (
      <div className="py-16 flex justify-center">
        <Spinner size="w-6 h-6" />
      </div>
    )
  }

  /**
   * Sync sits at the top of the dashboard, folded, because this is the page you are on
   * when you notice games are missing. It opens itself when there are none at all — then
   * it is the only thing on the page worth doing.
   */
  const sync = profile && (
    <SyncPanel
      userId={userId}
      profile={profile}
      startFolded={games.length > 0}
      onSynced={() => load()}
    />
  )

  if (games.length === 0) {
    return (
      <>
        {sync}
        <p className="py-12 text-center text-zinc-500">No games stored yet.</p>
      </>
    )
  }

  const up = current
    ? {
        label: parent ? openingLabel(parent.opening) : 'All games',
        onSelect: () => patch({ opening: parent ? parent.opening.id : ALL_OPENINGS }),
      }
    : undefined

  return (
    <>
      {sync}

      <FilterPanel
        filters={filters}
        setFilters={setFilters}
        patch={patch}
        games={games ?? []}
        scoped={scoped}
        allNodes={allNodes}
        openings={openings}
        availableControls={availableControls}
        path={path}
        refresh={refresh}
        refreshing={refreshing}
        arrivals={arrivals}
      />

      <Panel
        id="results"
        title="Results"
        meta={
          eloTotal && eloTotal.counted > 0 ? (
            <span className="tabular-nums">
              {split.overall.score}% ·{' '}
              <span
                className={
                  eloTotal.net > 0
                    ? 'text-emerald-400'
                    : eloTotal.net < 0
                      ? 'text-red-400'
                      : 'text-zinc-400'
                }
              >
                {formatDelta(eloTotal.net)} Elo
              </span>
            </span>
          ) : (
            `${split.overall.score}%`
          )
        }
        actions={
          /*
            The slice travels with the link: "what went wrong in these games" is the same
            question asked of the same set. It was a full-width card of its own between the
            filters and the figures, which is a lot of page for one link.
          */
          <Link
            href={`/mistakes${search}`}
            className="text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
          >
            What went wrong →
          </Link>
        }
      >
        <div className="grid gap-3 md:grid-cols-3">
          <StatBlockCard label="Overall" stats={split.overall} />
          <StatBlockCard label={COLOR_LABEL.white} stats={split.white} />
          <StatBlockCard label={COLOR_LABEL.black} stats={split.black} />
        </div>
      </Panel>

      <EloPanel
        pool={pool ? `${SOURCE_LABEL[pool.source]} ${pool.timeClass}` : null}
        total={eloTotal}
        rows={eloRows}
        note={eloNote}
        sites={poolChoices.sites}
        classes={poolChoices.classes}
      />

      {breakdown.length > 0 ? (
        <VariationTable
          title={
            current
              ? // a line with no children of its own shows only where its games went, and
                // calling that "sub-variations" would name the rows after what they are not
                current.children.length > 0
                ? `Sub-variations of ${openingLabel(current.opening)}`
                : `Out of ${openingLabel(current.opening)}`
              : 'By opening'
          }
          rows={breakdown}
          up={up}
          eloColumns={columns}
        />
      ) : (
        current &&
        up && (
          <div className="flex flex-col gap-2">
            <button
              onClick={up.onSelect}
              className="flex items-center gap-2 text-xs text-zinc-400 hover:text-zinc-100 transition-colors self-start"
            >
              <span aria-hidden="true">↑</span>
              Back to {up.label}
            </button>
            <p className="text-xs text-zinc-600">
              No sub-variations saved under {openingLabel(current.opening)} yet —{' '}
              <Link href="/openings" className="underline text-zinc-400">
                add a longer line
              </Link>{' '}
              and it will nest here.
            </p>
          </div>
        )
      )}


      <RatingPanel
        history={history}
        from={sinceTimestamp(filters.since)}
        source={filters.source}
      />

      <ClockPanel stats={clock} totalGames={scoped.length} />

      <ShapePanel
        games={scoped}
        active={shape}
        onPick={value => patch({ shape: value })}
      />

      <ThinkPanel
        phases={phases}
        endedIn={endedIn}
        onPickPhase={label => patch({ endedIn: endedIn === label ? null : label })}
      />

      <Panel
        id="games"
        title="Games"
        meta={`${scoped.length}`}
        actions={
          queueSize > 0 ? (
            <span className="flex items-center gap-2 text-xs text-zinc-500">
              <Spinner size="w-3 h-3" />
              analysing {queueSize} game{queueSize === 1 ? '' : 's'}
              <button
                onClick={stopAll}
                title="Empty the queue and stop the game being analysed"
                className="text-zinc-400 hover:text-zinc-100 transition-colors"
              >
                Stop all
              </button>
            </span>
          ) : undefined
        }
      >
        {scoped.length === 0 ? (
          <div className="py-12 text-center text-zinc-500">No games match these filters.</div>
        ) : (
          <>
            <div className="flex flex-col divide-y divide-zinc-800 border border-zinc-800 rounded-xl overflow-hidden">
              {scoped.slice(0, limit).map(game => (
                <GameRow
                  key={game.id}
                  userId={userId}
                  game={game}
                  route={routesByGame.get(game.id) ?? []}
                  change={changes.get(game.id)}
                  href={hrefFor(game)}
                />
              ))}
            </div>
            {scoped.length > limit && (
              <button
                onClick={() => setLimit(prev => prev + PAGE_SIZE)}
                className="self-center text-sm text-zinc-400 hover:text-zinc-200 transition-colors"
              >
                Show more ({scoped.length - limit} left)
              </button>
            )}
          </>
        )}
      </Panel>
    </>
  )
}

export default function DashboardPage() {
  return (
    <PageShell title="Dashboard" wide>
      {user => (
        <Suspense
          fallback={
            <div className="py-16 flex justify-center">
              <Spinner size="w-6 h-6" />
            </div>
          }
        >
          <DashboardBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
