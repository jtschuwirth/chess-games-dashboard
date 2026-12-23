'use client'

import { Fragment, Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import ColorDot from '@/components/ColorDot'
import FilterBar from '@/components/FilterBar'
import GameTable from '@/components/GameTable'
import OpeningTable, { type OpeningRow } from '@/components/OpeningTable'
import PageShell, { LoadError } from '@/components/PageShell'
import PhasesView from '@/components/PhasesView'
import RatingPanel from '@/components/RatingPanel'
import Panel from '@/components/Section'
import { LINK } from '@/components/ui'
import { Delta, DivergingBar, Meter, ResultBar } from '@/components/ui/Figures'
import Info from '@/components/ui/Info'
import PageHeader from '@/components/ui/PageHeader'
import Icon from '@/components/ui/Icon'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import Tabs from '@/components/ui/Tabs'
import { controlsByClass, gamePhases, phaseRange } from '@/lib/clocks'
import { ALL_OPENINGS, UNCLASSIFIED_OPENING } from '@/lib/dashboard-filters'
import { getRatingHistory } from '@/lib/firestore'
import { sinceTimestamp } from '@/lib/game-filters'
import { countBy, mistakeRows } from '@/lib/mistakes'
import { withFrom } from '@/lib/nav'
import {
  MIN_ROW_GAMES,
  branchAbove,
  branchesFrom,
  findPath,
  formatMoves,
  gameMatchesNode,
  groupBySubvariation,
  lineNameFrom,
  openingRoute,
  openingTagNodes,
  sideOf,
  subtreeOpenings,
  type OpeningNode,
} from '@/lib/opening'
import { eloTally, ratingPool, type EloTally } from '@/lib/rating-change'
import type { RatingHistory } from '@/lib/rating-history'
import { averageDecidingMove } from '@/lib/shape'
import { computeSplit, computeStats, type StatBlock } from '@/lib/stats'
import { studyTagName } from '@/lib/study-tags'
import { openSync } from '@/lib/synced'
import { useSlice } from '@/lib/use-slice'
import { VERDICT_LABEL, verdictTally } from '@/lib/verdict'
import { SOURCE_LABEL, type GameRecord, type OpeningColor } from '@/types/chess'

const VIEWS = [
  { value: 'overview', label: 'Overview' },
  { value: 'openings', label: 'By opening' },
  { value: 'phases', label: 'Phases and clock' },
] as const
type View = (typeof VIEWS)[number]['value']

type Slice = ReturnType<typeof useSlice>

/** One line's games, and what they did to your rating. */
interface EloRow {
  key: string
  name: string
  /** The lines above it, root first: "Exchange Variation" names several openings. */
  above: string[]
  /** Every game that reached the line, where some of them are counted on a more specific row. */
  reached?: number
  color?: OpeningColor
  stats: StatBlock
  tally: EloTally
  /** The lines its games went into, however few each holds. They add up to the row. */
  under?: EloRow[]
  onSelect?: () => void
}

function DashboardBody({ userId }: { userId: string }) {
  const asked = useSearchParams().get('view')
  const [view, setView] = useState<View>(VIEWS.find(entry => entry.value === asked)?.value ?? 'overview')
  const slice = useSlice(userId, view === 'overview' ? {} : { view })
  const { games, scoped, filters, patch, error, reload, bar, search } = slice

  return (
    <>
      <PageHeader
        title="Dashboard"
        actions={
          scoped.length > 0 && (
            <Button kind="default" icon="target" href={withFrom(`/learn${search}`, '/dashboard')}>
              Practise these mistakes
            </Button>
          )
        }
      />
      {error ? (
        <LoadError message={error} onRetry={reload} />
      ) : games === null ? (
        <Skeleton rows={6} />
      ) : games.length === 0 ? (
        <NoGames />
      ) : (
        <>
          <FilterBar {...bar} />
          <Tabs label="Dashboard views" tabs={[...VIEWS]} value={view} onChange={setView} />
          {scoped.length === 0 ? (
            <Panel>
              <EmptyState title="No games match these filters">Widen them, or reset them from the bar above.</EmptyState>
            </Panel>
          ) : view === 'overview' ? (
            <Overview userId={userId} slice={slice} onOpenings={() => setView('openings')} />
          ) : view === 'openings' ? (
            <ByOpening slice={slice} />
          ) : (
            <PhasesView games={scoped} filters={filters} patch={patch} />
          )}
        </>
      )}
    </>
  )
}

function NoGames() {
  return (
    <Panel>
      <EmptyState
        title="No games yet"
        action={
          <>
            <Button icon="sync" onClick={openSync}>
              Sync games
            </Button>
            <Button kind="default" href="/settings?tab=import">
              Import a game
            </Button>
          </>
        }
      >
        Bring your games in from Chess.com or Lichess, or paste one you played over the board.
      </EmptyState>
    </Panel>
  )
}

/**
 * Each game at the most specific line under the selection that still holds five of them,
 * so a line you play every week is named on its own and a one-off folds into its parent.
 */
function useEloRows({ scoped, tree, path, positionKeys, changes, patch }: Slice): EloRow[] {
  return useMemo(() => {
    const byId = new Map(scoped.map(game => [game.id, game]))
    const arrivals = new Map(
      scoped.map(game => [game.id, openingRoute(tree, game, positionKeys.get(game.id) ?? new Map())]),
    )
    const group = (selection: OpeningNode[], ids: string[], minimum?: number) =>
      groupBySubvariation(tree, selection, ids.map(id => ({ id, arrivals: arrivals.get(id) ?? [] })), minimum)
    const { rows, leftover, few } = group(path, [...arrivals.keys()])
    const row = (key: string, name: string, ids: string[], rest: Partial<EloRow> = {}): EloRow => {
      const games = ids.map(id => byId.get(id)).filter(game => game !== undefined)
      return { key, name, above: [], stats: computeStats(games), tally: eloTally(games, changes), ...rest }
    }
    const colorOf = (chain: OpeningNode[]) => chain.find(node => node.opening.color !== 'any')?.opening.color
    const ranked = (list: EloRow[]) =>
      list.filter(entry => entry.tally.counted > 0).sort((a, b) => b.tally.net - a.tally.net)
    /** The same games, each at the deepest line it reached. */
    const under = (selection: OpeningNode[], ids: string[]): EloRow[] | undefined => {
      const inside = group(selection, ids, 1)
      if (inside.rows.length === 0) return undefined
      const list = inside.rows.map(({ chain, gameIds }) => {
        const { opening } = chain[chain.length - 1]
        return row(opening.id, opening.name, gameIds, {
          above: chain.slice(selection.length, -1).map(node => node.opening.name),
          // the row above already says the side, unless it is a mix of openings
          color: selection.length === 0 ? colorOf(chain) : undefined,
          onSelect: () => patch({ opening: opening.id, arrival: null }),
        })
      })
      if (inside.leftover.length > 0) list.push(row('stopped', 'No saved line after it', inside.leftover))
      return ranked(list)
    }

    const result = rows.map(({ chain, gameIds }) => {
      const node = chain[chain.length - 1]
      const { opening } = node
      const reached = scoped.filter(game => gameMatchesNode(game, positionKeys.get(game.id) ?? new Map(), node)).length
      return row(opening.id, opening.name, gameIds, {
        above: chain.slice(0, -1).map(node => node.opening.name),
        reached: reached > gameIds.length ? reached : undefined,
        color: colorOf(chain),
        under: under(chain, gameIds),
        onSelect: () => patch({ opening: opening.id, arrival: null }),
      })
    })
    const current = path.at(-1)
    if (current) {
      // what stopped at the picked line, and what is under it too seldom to stand on its own
      const own = [...leftover, ...few]
      if (own.length > 0) {
        result.push(
          row('own', current.opening.name, own, {
            above: path.slice(0, -1).map(node => node.opening.name),
            reached: rows.length > 0 ? scoped.length : undefined,
            color: colorOf(path),
            under: under(path, own),
          }),
        )
      }
    } else {
      if (leftover.length > 0) {
        result.push(
          row('none', 'Not in a saved opening', leftover, {
            onSelect: () => patch({ opening: UNCLASSIFIED_OPENING, arrival: null }),
          }),
        )
      }
      if (few.length > 0) result.push(row('few', `Lines under ${MIN_ROW_GAMES} games each`, few, { under: under([], few) }))
    }
    return ranked(result)
  }, [scoped, tree, path, positionKeys, changes, patch])
}

/** The presses that get to one site and one class, when the slice spans several. */
function PoolChoice({ slice: { scoped, patch, bar } }: { slice: Slice }) {
  const sources = [...new Set(scoped.map(game => game.source))]
  const present = new Set(scoped.map(game => game.timeClass))
  const classes = controlsByClass(bar.availableControls).filter(group => present.has(group.timeClass))
  return (
    <Notice
      action={
        sources.length > 1
          ? sources.map(source => (
              <Chip key={source} active={false} onClick={() => patch({ source })}>
                {SOURCE_LABEL[source]}
              </Chip>
            ))
          : classes.map(group => (
              <Chip
                key={group.timeClass}
                active={false}
                onClick={() => patch({ timeControls: group.controls.map(control => control.key) })}
              >
                <span className="first-letter:uppercase">{group.timeClass}</span>
              </Chip>
            ))
      }
    >
      Ratings only add up inside one site and one time control. Narrow to see what each opening won or lost.
    </Notice>
  )
}

/** What the rating sum left out, and what would fix it. */
function MissingChanges({ slice: { scoped, changes } }: { slice: Slice }) {
  const pool = ratingPool(scoped)
  const { games, counted } = eloTally(scoped, changes)
  if (!pool || games === counted) return null
  const missing = `${games - counted} game${games - counted === 1 ? '' : 's'}`
  return (
    <Notice>
      {pool.source === 'lichess'
        ? `${missing} synced before rating changes were kept, so they are left out of the rating figures.`
        : pool.source === 'upload'
          ? `${missing} with no rating change entered. Set it on the game.`
          : `${missing} with no earlier game to measure from, so left out of the rating figures.`}
    </Notice>
  )
}

function Overview({ userId, slice, onOpenings }: { userId: string; slice: Slice; onOpenings: () => void }) {
  const { scoped, filters, search, changes, routeOf } = slice
  const { overall, white, black } = useMemo(() => computeSplit(scoped), [scoped])
  const pool = useMemo(() => ratingPool(scoped), [scoped])
  const elo = useEloRows(slice)
  // the lines worth knowing about are at the two ends
  const shown = elo.length > 6 ? [...elo.slice(0, 3), ...elo.slice(-3)] : elo

  const [history, setHistory] = useState<RatingHistory>({})
  useEffect(() => {
    // the chart says nothing is recorded where this fails, and the rest of the page stands
    getRatingHistory(userId).then(setHistory, () => {})
  }, [userId, slice.games])

  return (
    <>
      <div className="grid gap-4 min-[1100px]:grid-cols-2">
        <Panel title="Results" flush>
          <div className="px-4 nav:px-5 pb-4 -mt-px bg-surface">
            <div className="flex items-baseline gap-2.5 mb-3.5">
              <span className="text-2xl font-semibold text-ink">{overall.score}%</span>
              <span className="text-sm text-ink-3">
                score over {overall.total} game{overall.total === 1 ? '' : 's'}
              </span>
            </div>
            <ResultBar large wins={overall.wins} draws={overall.draws} losses={overall.losses} />
            <div className="flex gap-5 mt-3 text-sm">
              <span>
                <span className="font-semibold text-win">{overall.wins}</span> won
              </span>
              <span>
                <span className="font-semibold text-ink">{overall.draws}</span> drawn
              </span>
              <span>
                <span className="font-semibold text-loss">{overall.losses}</span> lost
              </span>
            </div>
          </div>
          <table className="tbl">
            <thead>
              <tr>
                <th>Side</th>
                <th className="r">Games</th>
                <th className="r">Won</th>
                <th className="r">Drawn</th>
                <th className="r">Lost</th>
                <th className="hide-m w-[17%]" aria-label="Results" />
                <th className="r">Score</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['white', 'White', white],
                  ['black', 'Black', black],
                ] as const
              ).map(([color, label, stats]) => (
                <tr key={color}>
                  <th scope="row">
                    <ColorDot color={color} size="w-[11px] h-[11px]" className="mr-2 -mt-px" />
                    <span className="max-nav:hidden">As </span>
                    {label}
                  </th>
                  <td className="r">{stats.total}</td>
                  <td className="r text-win">{stats.wins}</td>
                  <td className="r">{stats.draws}</td>
                  <td className="r text-loss">{stats.losses}</td>
                  <td className="hide-m">
                    <ResultBar wins={stats.wins} draws={stats.draws} losses={stats.losses} />
                  </td>
                  <td className="r font-semibold text-ink">{stats.total > 0 && `${stats.score}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <RatingPanel
          history={history}
          from={sinceTimestamp(filters.since)}
          source={filters.source}
          timeClass={pool?.timeClass}
        />
      </div>

      <div className="grid gap-4 min-[1100px]:grid-cols-2">
        <Panel
          flush
          title="Rating won and lost by opening"
          actions={
            <button type="button" onClick={onOpenings} className={LINK}>
              All openings
            </button>
          }
        >
          {!pool ? (
            <div className="p-5">
              <PoolChoice slice={slice} />
            </div>
          ) : shown.length === 0 ? (
            <p className="p-5 text-sm text-ink-3">None of these games carries a rating change.</p>
          ) : (
            <RatingTable rows={shown} />
          )}
        </Panel>
        <MistakeSummary games={scoped} search={search} />
      </div>

      <Panel
        flush
        title="Recent games"
        actions={
          <Link href={withFrom(`/games${search}`, '/dashboard')} className={LINK}>
            All {scoped.length} games
          </Link>
        }
      >
        <GameTable
          userId={userId}
          games={scoped.slice(0, 5)}
          routeOf={routeOf}
          changes={changes}
          hrefFor={game => withFrom(`/games/${game.id}${search}`, '/dashboard')}
        />
      </Panel>
    </>
  )
}

function MistakeSummary({ games, search }: { games: GameRecord[]; search: string }) {
  const rows = useMemo(() => mistakeRows(games), [games])
  const kinds = useMemo(() => verdictTally(games).byVerdict.slice(0, 5), [games])
  const analysed = games.some(game => game.analysis)

  const worst = [...countBy(rows, row => row.phase ?? '')].sort((a, b) => b[1] - a[1])[0]
  const phase = worst && worst[1] * 2 > rows.length ? gamePhases().find(entry => entry.label === worst[0]) : null

  return (
    <Panel
      title={
        rows.length > 0 ? `Where your ${rows.length} mistake${rows.length === 1 ? ' comes' : 's come'} from` : 'Your mistakes'
      }
      actions={
        <Link href={withFrom(`/mistakes${search}`, '/dashboard')} className={LINK}>
          All mistakes
        </Link>
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-ink-3">
          {analysed ? 'Nothing marked in these games.' : 'None of these games are analysed yet. Analyse one from the list below.'}
        </p>
      ) : (
        <>
          {phase && (
            <Notice>
              {worst[1]} of them come from{' '}
              <span className="font-semibold text-ink">{phaseRange(phase, true).toLowerCase()}</span>, more than all other
              phases together.
            </Notice>
          )}
          {kinds.length === 0 ? (
            <p className="text-sm text-ink-3">None of them have been read for their kind yet.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {kinds.map(row => (
                <div key={row.kind}>
                  <div className="flex justify-between text-sm mb-[5px] text-ink">
                    <span className="first-letter:uppercase">{VERDICT_LABEL[row.kind]}</span>
                    <span className="font-semibold">{row.count}</span>
                  </div>
                  <Meter share={row.count / kinds[0].count} tone="mistake" />
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Panel>
  )
}

/** The line's own name, after the quieter names of the lines it is saved under. */
function LineName({ row }: { row: EloRow }) {
  return (
    <>
      {row.above.length > 0 && <span className="font-normal text-ink-3">{row.above.join(' › ')} › </span>}
      {row.name}
      {row.reached && ', other lines'}
    </>
  )
}

/** What each line did to your rating, best first. A row opens the lines its games went into. */
function RatingTable({ rows, worstFirst = false }: { rows: EloRow[]; worstFirst?: boolean }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const widest = Math.max(1, ...rows.flatMap(row => [row, ...(row.under ?? [])]).map(row => Math.abs(row.tally.net)))
  const inOrder = (list: EloRow[]) => (worstFirst ? list.toReversed() : list)

  const draw = (row: EloRow, inside = false) => (
    <tr key={row.key}>
      <th scope="row">
        <div className={`flex items-center ${inside ? 'pl-[22px]' : ''}`}>
          {row.under ? (
            <button
              type="button"
              aria-expanded={open.has(row.key)}
              aria-label={`${open.has(row.key) ? 'Close' : 'Open'} the lines in ${row.name}`}
              onClick={() =>
                setOpen(current => {
                  const next = new Set(current)
                  if (!next.delete(row.key)) next.add(row.key)
                  return next
                })
              }
              className="w-6 h-8 -ml-1 inline-flex items-center justify-center shrink-0 rounded-tag text-ink-3 hover:text-ink"
            >
              <Icon name={open.has(row.key) ? 'down' : 'right'} size="w-3.5 h-3.5" />
            </button>
          ) : (
            <span className="w-5 shrink-0" />
          )}
          <div className="min-w-0">
            {row.color && <ColorDot color={row.color} size="w-[11px] h-[11px]" className="mr-2 -mt-px" />}
            {row.onSelect ? (
              <button type="button" onClick={row.onSelect} className="text-left hover:underline">
                <LineName row={row} />
              </button>
            ) : (
              <LineName row={row} />
            )}
          </div>
        </div>
      </th>
      <td className="r">{row.tally.counted}</td>
      <td className="r">
        <Delta value={Math.round(row.tally.net * 100) / 100} />
      </td>
      <td>
        <DivergingBar share={row.tally.net / widest} />
      </td>
    </tr>
  )

  return (
    <table className="tbl">
      <thead>
        <tr>
          <th className="w-[44%]">Opening</th>
          <th className="r">Games</th>
          <th className="r">Net</th>
          <th className="w-[28%]" aria-label="Net rating" />
        </tr>
      </thead>
      <tbody>
        {inOrder(rows).map(row => (
          <Fragment key={row.key}>
            {draw(row)}
            {open.has(row.key) && inOrder(row.under ?? []).map(child => draw(child, true))}
          </Fragment>
        ))}
      </tbody>
    </table>
  )
}

function Highlight({ label, row, figure, note }: { label: string; row: EloRow; figure: React.ReactNode; note: React.ReactNode }) {
  return (
    <section className="bg-surface border border-line rounded-card p-5 min-w-0">
      <div className="text-sm text-ink-3">{label}</div>
      <div className="my-0.5 text-lg font-semibold text-ink break-words">
        <LineName row={row} /> {figure}
      </div>
      <div className="text-sm">{note}</div>
    </section>
  )
}

const side = (color?: OpeningColor) => (color === 'white' ? ' as White' : color === 'black' ? ' as Black' : '')

function ByOpening({ slice }: { slice: Slice }) {
  const { scoped, tree, path, positionKeys, changes, patch, filters, openingTags } = slice
  const { opening, then } = filters
  const pool = useMemo(() => ratingPool(scoped), [scoped])
  const lines = useEloRows(slice)
  const elo = lines.filter(row => row.key !== 'few' && row.key !== 'none')
  const [allLines, setAllLines] = useState(false)
  const current = path.at(-1) ?? null
  const parent = path.at(-2) ?? null
  const unclassified = opening === UNCLASSIFIED_OPENING

  /** With no line picked, a picked tag makes one row per line carrying it. */
  const tagged = useMemo(
    () =>
      filters.openingTags.length > 0 && opening === ALL_OPENINGS ? openingTagNodes(tree, filters.openingTags) : null,
    [filters.openingTags, opening, tree],
  )
  /** Where the games went from the position picked, saved or not. */
  const branches = useMemo(
    () =>
      current || unclassified
        ? branchesFrom(tree, current, then, scoped, game => positionKeys.get(game.id) ?? new Map())
        : null,
    [tree, current, unclassified, then, scoped, positionKeys],
  )

  const rows = useMemo(() => {
    const figures = (games: GameRecord[]) => ({
      stats: computeStats(games),
      decidedAt: averageDecidingMove(games),
      tally: eloTally(games, changes),
    })
    const matching = (games: GameRecord[], node: OpeningNode) =>
      games.filter(game => gameMatchesNode(game, positionKeys.get(game.id) ?? new Map(), node))

    function lineRow(node: OpeningNode, games: GameRecord[], above: OpeningNode | null): OpeningRow {
      const from = above?.opening.moves.length ?? 0
      const under = node.children
        .map(child => ({ child, games: matching(games, child) }))
        .filter(entry => entry.games.length > 0)
        .sort((a, b) => b.games.length - a.games.length)
      return {
        key: node.opening.id,
        name: node.opening.name,
        color: above && above.opening.color === node.opening.color ? undefined : node.opening.color,
        note: formatMoves(node.opening.moves.slice(from), from),
        ...figures(games),
        children: under.length > 0 ? () => under.map(entry => lineRow(entry.child, entry.games, node)) : undefined,
        onSelect: () => patch({ opening: node.opening.id }),
      }
    }

    const nodes = tagged ?? (unclassified || then.length > 0 ? [] : current ? current.children : tree)
    const claimed = new Set<string>()
    const result: OpeningRow[] = []
    for (const node of nodes) {
      const games = matching(scoped, node)
      if (games.length === 0) continue
      for (const game of games) claimed.add(game.id)
      const row = lineRow(node, games, tagged ? null : current)
      // a tag's lines sit in different places, so each is named by its whole path
      if (tagged) row.name = findPath(tree, node.opening.id).map(entry => entry.opening.name).join(' › ')
      result.push(row)
    }
    result.sort((a, b) => b.stats.total - a.stats.total)

    if (!branches) {
      const rest = scoped.filter(game => !claimed.has(game.id))
      if (rest.length > 0) {
        result.push({
          key: 'unclassified',
          name: 'Not in a saved opening',
          ...figures(rest),
          onSelect: () => patch({ opening: UNCLASSIFIED_OPENING }),
        })
      }
      return result
    }

    const under = new Set(current ? subtreeOpenings(current).map(line => line.id) : [])
    const ply = (current?.opening.ply ?? 0) + then.length
    for (const { node, games } of branches.lines) {
      result.push({
        key: `to:${node.opening.id}`,
        name: lineNameFrom(tree, path, node),
        note: formatMoves(node.opening.moves),
        ...figures(games),
        onSelect: () =>
          patch({ opening: node.opening.id, arrival: under.has(node.opening.id) ? null : 'transposed' }),
      })
    }
    for (const { moves, instead, games, unsaved, onward } of branches.moves) {
      result.push({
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
            .join('. ') || undefined,
        ...figures(games),
        onSelect: () => patch({ then: [...then, ...moves] }),
      })
    }
    if (branches.ended.length > 0) {
      result.push({ key: 'ended', name: 'Ended before another branch', ...figures(branches.ended) })
    }
    return result
  }, [scoped, tree, path, current, positionKeys, changes, patch, unclassified, then, branches, tagged])

  const ply = current?.opening.ply ?? 0
  const picked = current?.opening.name ?? 'Not in a saved opening'
  const above = branchAbove(current, then, sideOf(scoped))
  const up =
    then.length > 0
      ? { label: above.length > 0 ? formatMoves(above, ply) : picked, onSelect: () => patch({ then: above }) }
      : branches
        ? {
            label: parent?.opening.name ?? 'all openings',
            onSelect: () => patch({ opening: parent?.opening.id ?? ALL_OPENINGS }),
          }
        : undefined
  const title =
    then.length > 0
      ? `${picked}, ${formatMoves(then, ply)}`
      : tagged
        ? `Tagged ${filters.openingTags.map(id => studyTagName(id, openingTags)).join(', ')}`
        : current
          ? `Out of ${picked}`
          : unclassified
            ? picked
            : 'Openings you reached'

  const best = elo[0]?.tally.net > 0 ? elo[0] : null
  const worst = (elo.at(-1)?.tally.net ?? 0) < 0 ? elo.at(-1) : null
  const perfect = elo.filter(row => row.stats.score === 100).sort((a, b) => b.stats.total - a.stats.total)[0]
  const summary = (row: EloRow) => `${row.stats.total}${row.reached ? ` of ${row.reached}` : ''} games${side(row.color)}, ${row.stats.score}% score`

  return (
    <>
      {!pool ? (
        <PoolChoice slice={slice} />
      ) : (
        <>
          {(best || worst || perfect) && (
            <div className="grid gap-4 nav:grid-cols-3">
              {best && (
                <Highlight label="Best for your rating" row={best} figure={<Delta value={Math.round(best.tally.net)} />} note={summary(best)} />
              )}
              {worst && (
                <Highlight label="Worst for your rating" row={worst} figure={<Delta value={Math.round(worst.tally.net)} />} note={summary(worst)} />
              )}
              {perfect && (
                <Highlight
                  label="Perfect so far"
                  row={perfect}
                  figure={
                    <span className="text-win">
                      {perfect.stats.wins} of {perfect.stats.total}
                    </span>
                  }
                  note={
                    <>
                      {perfect.color === 'any' || !perfect.color ? '' : `All${side(perfect.color)}, `}
                      <Delta value={Math.round(perfect.tally.net)} /> rating
                    </>
                  }
                />
              )}
            </div>
          )}
          <MissingChanges slice={slice} />
          {lines.length > 0 && (
            <Panel
              flush
              title={
                <>
                  Rating by line
                  <Info label="How games are counted">
                    Each game counts once, at the most specific line it reached that holds at least {MIN_ROW_GAMES} games.
                    Other lines are the games left over once the rows under that opening have taken theirs. Open a row to see
                    which lines its games went into.
                  </Info>
                </>
              }
              meta={`${lines.length} row${lines.length === 1 ? '' : 's'}, worst first`}
              actions={
                <Button kind="default" aria-expanded={allLines} onClick={() => setAllLines(open => !open)}>
                  {allLines ? 'Hide' : 'Show all'}
                </Button>
              }
            >
              {allLines && <RatingTable rows={lines} worstFirst />}
            </Panel>
          )}
        </>
      )}
      <OpeningTable title={title} rows={rows} up={up} rated={pool !== null} />
    </>
  )
}

export default function DashboardPage() {
  return (
    <PageShell title="Dashboard" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={6} />}>
          <DashboardBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
