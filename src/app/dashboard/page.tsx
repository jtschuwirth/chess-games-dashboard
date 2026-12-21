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
import { useVocabulary } from '@/lib/use-vocabulary'
import { studyTagName } from '@/lib/study-tags'
import { sinceTimestamp } from '@/lib/game-filters'
import type { RatingHistory } from '@/lib/rating-history'
import {
  branchAbove,
  branchesFrom,
  buildOpeningTree,
  openingTagNodes,
  findPath,
  flattenTree,
  formatMoves,
  gameMatchesNode,
  lineNameFrom,
  openingLabel,
  openingRoute,
  routeSteps,
  sideOf,
  subtreeOpenings,
  groupBySubvariation,
  MIN_ROW_GAMES,
  type RouteStep,
} from '@/lib/opening'
import { arrivalCounts, positionKeyMap, scopeGames } from '@/lib/scope'
import { withFrom } from '@/lib/nav'
import {
  ALL_OPENINGS,
  UNCLASSIFIED_OPENING,
  patchFilters,
  readFilters,
  writeFilters,
  type Filters,
} from '@/lib/dashboard-filters'
import { averageDecidingMove, cycleDecider, decidedByPhase } from '@/lib/shape'
import { computeClockStats, computePhases, controlsByClass, timeControlsIn } from '@/lib/clocks'
import {
  eloTally,
  formatDelta,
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

  const { opening, endedIn, decidedIn, shape } = filters

  /** Mirror the filters into the address bar so a reload — or a shared link — restores the view. */
  useEffect(() => {
    window.history.replaceState(null, '', window.location.pathname + writeFilters(filters))
  }, [filters])

  const patch = useCallback((changes: Partial<Filters>) => {
    setFilters(prev => patchFilters(prev, changes))
    setLimit(PAGE_SIZE)
  }, [])

  /** State only moves in the callbacks: setting it synchronously here would cascade. */
  const openingTags = useVocabulary(userId, 'openings')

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
  /** A tag picked in the Opening row: the lines carrying it, each a row of the breakdown. */
  const tagged = useMemo(() => {
    // with no line picked, the breakdown is one row per line carrying a picked tag
    if (filters.openingTags.length === 0 || opening !== ALL_OPENINGS) return null
    return {
      label: filters.openingTags.map(id => studyTagName(id, openingTags)).join(', '),
      nodes: openingTagNodes(tree, filters.openingTags),
    }
  }, [opening, filters.openingTags, openingTags, tree])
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

  const split = useMemo(() => computeSplit(scoped), [scoped])
  const clock = useMemo(() => computeClockStats(scoped), [scoped])
  const phases = useMemo(() => computePhases(scoped), [scoped])
  const decided = useMemo(() => decidedByPhase(scoped), [scoped])

  /** How each visible game got where it got, computed only for the rendered slice. */
  const routesByGame = useMemo(() => {
    const map = new Map<string, RouteStep[]>()
    for (const game of scoped.slice(0, limit)) {
      const steps = routeSteps(openingRoute(tree, game, positionKeys.get(game.id) ?? new Map()))
      if (steps.length > 0) map.set(game.id, steps)
    }
    return map
  }, [scoped, limit, tree, positionKeys])

  const { then } = filters
  /** Where the slice's games went from the position picked, saved or not. */
  const branches = useMemo(
    () =>
      current || unclassifiedView
        ? branchesFrom(tree, current, then, scoped, game => positionKeys.get(game.id) ?? new Map())
        : null,
    [tree, current, unclassifiedView, then, scoped, positionKeys],
  )

  /**
   * One row per saved sub-variation, then the saved lines games transposed into, then one
   * per move that left them all, theirs or yours. Pressing a move keeps the opening and
   * adds the move, so the games can be walked to the end without saving a line.
   */
  const breakdown = useMemo(() => {
    const row = (games: GameRecord[]) => ({
      stats: computeStats(games),
      decidedAt: averageDecidingMove(games),
    })

    const children = tagged
      ? tagged.nodes
      : unclassifiedView || then.length > 0
        ? []
        : current
          ? current.children
          : tree
    const claimed = new Set<string>()
    const rows: VariationRow[] = children.map(node => {
      const matching = scoped.filter(game =>
        gameMatchesNode(game, positionKeys.get(game.id) ?? new Map(), node),
      )
      for (const game of matching) claimed.add(game.id)

      return {
        key: node.opening.id,
        // a tag's lines sit in different places, so each is named by its whole path
        name: tagged
          ? findPath(tree, node.opening.id).map(entry => entry.opening.name).join(' › ')
          : openingLabel(node.opening),
        note: formatMoves(node.opening.moves),
        ...row(matching),
        onSelect: () => patch({ opening: node.opening.id }),
      }
    })
    rows.sort((a, b) => b.stats.total - a.stats.total)

    if (!branches) {
      const rest = scoped.filter(game => !claimed.has(game.id))
      if (rest.length > 0) {
        rows.push({
          key: 'unclassified',
          name: 'Not in a saved opening',
          ...row(rest),
          onSelect: () => patch({ opening: UNCLASSIFIED_OPENING }),
        })
      }
      return rows
    }

    const under = new Set(current ? subtreeOpenings(current).map(line => line.id) : [])
    const ply = (current?.opening.ply ?? 0) + then.length

    for (const { node, games } of branches.lines) {
      rows.push({
        key: `to:${node.opening.id}`,
        name: lineNameFrom(tree, path, node),
        note: formatMoves(node.opening.moves),
        ...row(games),
        onSelect: () =>
          patch({
            opening: node.opening.id,
            arrival: under.has(node.opening.id) ? null : 'transposed',
          }),
      })
    }

    for (const { moves, instead, games, unsaved, onward } of branches.moves) {
      rows.push({
        key: `move:${moves.join(' ')}`,
        // games that went on into a saved line are in its row above, so this is what is left
        name: onward > 0 ? `Other lines with ${formatMoves(moves, ply)}` : formatMoves(moves, ply),
        note:
          [
            instead.length > 0 && `You left your repertoire: ${instead.join(' or ')} is saved here`,
            unsaved < games.length && `${unsaved} of them in no saved sub-variation`,
            onward > 0 && `${onward} more went on into a saved line above`,
          ]
            .filter(Boolean)
            .join(' · ') || undefined,
        ...row(games),
        onSelect: () => patch({ then: [...then, ...moves] }),
      })
    }

    if (branches.ended.length > 0) {
      rows.push({ key: 'ended', name: 'Ended before another branch', ...row(branches.ended) })
    }

    return rows
  }, [scoped, current, tree, positionKeys, patch, unclassifiedView, then, branches, path, tagged])

  /**
   * Each game at the most specific line under the selection that still holds five of
   * them — deep where you play a line often, folded into its parent where you do not —
   * placed by the line it ended in rather than the move order it took.
   */
  const eloRows = useMemo<EloRow[]>(() => {
    if (!pool) return []

    const byId = new Map(scoped.map(game => [game.id, game]))
    const { rows, leftover, few } = groupBySubvariation(
      tree,
      path,
      scoped.map(game => ({
        id: game.id,
        arrivals: openingRoute(tree, game, positionKeys.get(game.id) ?? new Map()),
      })),
    )
    const gamesOf = (ids: string[]) => ids.map(id => byId.get(id)).filter(game => game !== undefined)

    const result: EloRow[] = rows.map(row => {
      const node = row.chain[row.chain.length - 1]
      return {
        key: node.opening.id,
        lead: row.chain.slice(0, path.length).map(entry => entry.opening.name),
        names: row.chain.slice(path.length).map(entry => entry.opening.name),
        color: row.chain.find(entry => entry.opening.color !== 'any')?.opening.color,
        transposed: row.transposed,
        moves: formatMoves(node.opening.moves),
        tally: eloTally(gamesOf(row.gameIds), changes),
        onSelect: () => patch({ opening: node.opening.id, arrival: null }),
      }
    })

    const color = path.find(entry => entry.opening.color !== 'any')?.opening.color
    if (current) {
      // what stopped at the picked line, and what is under it too seldom to stand: the line itself
      const own = [...leftover, ...few]
      if (own.length > 0) {
        result.push({
          key: 'none',
          lead: path.slice(0, -1).map(entry => entry.opening.name),
          names: [current.opening.name],
          color,
          transposed: 0,
          moves: formatMoves(current.opening.moves),
          tally: eloTally(gamesOf(own), changes),
        })
      }
    } else {
      if (leftover.length > 0) {
        result.push({
          key: 'none',
          lead: [],
          names: ['Not in a saved opening'],
          transposed: 0,
          tally: eloTally(gamesOf(leftover), changes),
          onSelect: () => patch({ opening: UNCLASSIFIED_OPENING, arrival: null }),
        })
      }
      if (few.length > 0) {
        result.push({
          key: 'few',
          lead: [],
          names: [`Lines under ${MIN_ROW_GAMES} games each`],
          transposed: 0,
          tally: eloTally(gamesOf(few), changes),
        })
      }
    }

    return result.sort((a, b) => a.tally.net - b.tally.net || b.tally.counted - a.tally.counted)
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
          load()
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
      games={games}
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

  const ply = current?.opening.ply ?? 0
  const picked = current ? openingLabel(current.opening) : 'Not in a saved opening'
  const above = branchAbove(current, then, sideOf(scoped))
  const up =
    then.length > 0
      ? {
          label: above.length > 0 ? formatMoves(above, ply) : picked,
          onSelect: () => patch({ then: above }),
        }
      : branches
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
        openingTags={openingTags}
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
          <span className="flex items-center gap-4">
            <Link
              href={`/mistakes${search}`}
              className="text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              What went wrong →
            </Link>
            {/* Learn opens on these filters and waits for Apply, so the moves rows can be added first */}
            <Link
              href={`/learn${search}`}
              className="text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              Practise in Learn →
            </Link>
          </span>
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

      {(breakdown.length > 0 || up) && (
        <VariationTable
          title={
            then.length > 0
              ? `${picked} · ${formatMoves(then, ply)}`
              : tagged
                ? `Tag: ${tagged.label}`
                : current
                ? `Out of ${picked}`
                : unclassifiedView
                  ? picked
                  : 'By opening'
          }
          caption={breakdown.length === 0 ? 'No games here under these filters.' : undefined}
          rows={breakdown}
          up={up}
        />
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
        decided={decided}
        totalGames={scoped.length}
        endedIn={endedIn}
        decidedIn={decidedIn}
        onPickEnded={label => patch({ endedIn: endedIn === label ? null : label })}
        onPickDecided={label => patch({ decidedIn: cycleDecider(decidedIn, label) })}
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
