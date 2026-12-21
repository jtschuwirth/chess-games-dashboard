'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { BUTTON_OUTLINE } from '@/components/ui'
import { useSearchParams } from 'next/navigation'
import AccuracyPanel from '@/components/AccuracyPanel'
import FilterPanel from '@/components/FilterPanel'
import MoveFilterRows, { moveFilterPills } from '@/components/MoveFilterRows'
import MistakeHeatmap from '@/components/MistakeHeatmap'
import PageShell, { LoadError, Spinner, errorText } from '@/components/PageShell'
import Panel from '@/components/Section'
import ReviewPanel from '@/components/ReviewPanel'
import VerdictPanel from '@/components/VerdictPanel'
import { formatDuration, timeControlsIn } from '@/lib/clocks'
import {
  DEFAULT_FILTERS,
  ALL_OPENINGS,
  UNCLASSIFIED_OPENING,
  patchFilters,
  readFilters,
  writeFilters,
  type Filters,
} from '@/lib/dashboard-filters'
import { getGames, getOpenings, getPatterns, getTagGroups } from '@/lib/firestore'
import { useVocabulary } from '@/lib/use-vocabulary'
import MistakeEditDialog from '@/components/MistakeEditDialog'
import type { TagGroup } from '@/lib/tags'
import { withFrom } from '@/lib/nav'
import {
  NO_MISTAKE_FILTER,
  activeMoveRows,
  exceptSquares,
  markTint,
  matchesMistake,
  mistakeRows,
  readCount,
  readMoveFilter,
  toggleIn,
  writeMoveFilter,
  type MistakeFilter,
} from '@/lib/mistakes'
import { buildOpeningTree, findPath, flattenTree } from '@/lib/opening'
import { patternTags } from '@/lib/pattern'
import { formatEval, markColor } from '@/lib/review'
import {
  BREADTH_LABEL,
  STANDING_BADGE,
  STANDING_LABEL,
  VERDICT_LABEL,
  breadthOf,
  imbalanceAt,
  materialGlyphs,
  materialLabel,
  standingOf,
  verdictHint,
} from '@/lib/verdict'
import PieceSprites, { PieceIcon } from '@/components/PieceSprites'
import { arrivalCounts, positionKeyMap, scopeGames } from '@/lib/scope'
import type { GameRecord, OpeningLine, PatternRecord } from '@/types/chess'
import type { MistakeRow } from '@/lib/mistakes'

/** How many rows before the list becomes a page you scroll rather than read. */
const PAGE_SIZE = 60


/**
 * What the second pass made of one marked move, on the row it belongs to.
 *
 * The same three things the game view shows and in the same words, because a descriptor
 * that reads one way in a list and another on the game it came from is two vocabularies:
 * the name of the fall, coloured by the band it fell FROM, then the fall itself and how
 * many of the engine's candidates held — which is the part that says whether there was a
 * line to find or whether anything reasonable would have done.
 *
 * Nothing is drawn for a move the pass has not read, rather than a placeholder: the
 * panel's own heading says how many of those there are, which is the honest place for it.
 */
function Reading({ row }: { row: MistakeRow }) {
  if (!row.verdict) return <span />

  const from = standingOf(row.cpBefore)
  const to = standingOf(row.cpAfter)
  const breadth = breadthOf(row.verdict.holds, row.verdict.looked)
  const imbalance = imbalanceAt(row.verdict)

  return (
    /* below lg the row keeps the move, the square, the evaluation and the clock: a
       descriptor truncated to two characters is noise where those are still the point */
    <span className="hidden lg:flex items-center gap-2 min-w-0 flex-1">
      <span
        title={verdictHint(from, to, breadth)}
        className={`min-w-0 truncate text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded border ${STANDING_BADGE[from]}`}
      >
        {VERDICT_LABEL[row.verdict.verdict]}
      </span>

      {/*
        Where it landed and how many held. Where it started is its own column now, so
        printing `winning → level` here would be the same word twice on one row.
      */}
      <span
        className="hidden xl:inline text-[11px] text-zinc-600 whitespace-nowrap"
        title={`${STANDING_LABEL[from]} → ${STANDING_LABEL[to]}, ${BREADTH_LABEL[breadth]}`}
      >
        → {STANDING_LABEL[to]} · {row.verdict.holds}/{row.verdict.looked} good
      </span>

      {imbalance && (
        <span
          className="hidden lg:inline text-[11px] text-zinc-500 whitespace-nowrap"
          title={materialLabel(imbalance)}
        >
          {materialGlyphs(imbalance)}
        </span>
      )}
    </span>
  )
}

function MistakesBody({ userId }: { userId: string }) {
  const searchParams = useSearchParams()
  const [games, setGames] = useState<GameRecord[] | null>(null)
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [patterns, setPatterns] = useState<PatternRecord[]>([])
  const [filters, setFilters] = useState<Filters>(() => readFilters(searchParams))
  /** The four this page adds. They are not in the query string the game view reads. */
  const [mistakeFilter, setMistakeFilter] = useState<MistakeFilter>(() =>
    readMoveFilter(new URLSearchParams(searchParams.toString())),
  )
  const [limit, setLimit] = useState(PAGE_SIZE)
  /** The tag vocabulary, which the write-up form offers. */
  const [vocabulary, setVocabulary] = useState<TagGroup[]>([])
  /** The move whose write-up is open in the dialog. */
  const [editing, setEditing] = useState<MistakeRow | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  /** The same mirror the games dashboard keeps, so a link restores the same slice. */
  useEffect(() => {
    // the moves rows beside the games', so a reload keeps both
    const query = new URLSearchParams(writeFilters(filters).replace(/^\?/, ''))
    Object.entries(writeMoveFilter(mistakeFilter)).forEach(([key, value]) => query.set(key, value))
    const text = query.toString()
    window.history.replaceState(null, '', window.location.pathname + (text ? `?${text}` : ''))
  }, [filters, mistakeFilter])

  const patch = useCallback((changes: Partial<Filters>) => {
    setFilters(prev => patchFilters(prev, changes))
    setLimit(PAGE_SIZE)
  }, [])

  const openingTags = useVocabulary(userId, 'openings')

  const load = useCallback(
    (options?: { fresh: true }) =>
      Promise.all([
        getGames(userId, options),
        getOpenings(userId, options),
        getPatterns(userId, options),
        getTagGroups(userId),
      ])
        .then(([loadedGames, loadedOpenings, loadedPatterns, loadedTags]) => {
          setVocabulary(loadedTags)
          setGames(loadedGames)
          setOpenings(loadedOpenings)
          setPatterns(loadedPatterns)
          setLoadError(null)
        })
        .catch(caught =>
          setLoadError(errorText(caught, 'Could not load your games from Firestore.')),
        ),
    [userId],
  )

  useEffect(() => {
    load()
  }, [load])

  const refresh = useCallback(() => {
    setRefreshing(true)
    load({ fresh: true }).finally(() => setRefreshing(false))
  }, [load])

  const tree = useMemo(() => buildOpeningTree(openings), [openings])
  const allNodes = useMemo(() => flattenTree(tree), [tree])
  const positionKeys = useMemo(() => positionKeyMap(games ?? []), [games])
  const availableControls = useMemo(() => timeControlsIn(games ?? []), [games])
  const patternTagList = useMemo(() => patternTags(patterns), [patterns])

  const path = useMemo(
    () =>
      filters.opening === ALL_OPENINGS || filters.opening === UNCLASSIFIED_OPENING
        ? []
        : findPath(tree, filters.opening),
    [tree, filters.opening],
  )

  const scoped = useMemo(
    () => scopeGames(games ?? [], tree, positionKeys, filters),
    [games, tree, positionKeys, filters],
  )
  /** The Arrival chips' counts — null, and the row hidden, until a line is picked. */
  const arrivals = useMemo(
    () => arrivalCounts(games ?? [], tree, positionKeys, filters),
    [games, tree, positionKeys, filters],
  )


  /*
   * Every marked move in the slice, before this page's own two filters. The chips are
   * counted against this rather than against the filtered rows, so each one says what it
   * would give you — otherwise every chip but the active one reads zero, which is the
   * rule the patterns finder already follows.
   */
  const all = useMemo(() => mistakeRows(scoped), [scoped])
  const rows = useMemo(
    () => all.filter(row => matchesMistake(row, mistakeFilter)),
    [all, mistakeFilter],
  )
  /*
   * The board is the control that sets the square filter, so it is drawn with that one
   * left off — picking e5 must not leave a board with e5 on it and nothing else to pick.
   * Every other filter still narrows it, which is what makes "where do my queen blunders
   * land" a board worth choosing from.
   */
  const heatRows = useMemo(
    () => all.filter(row => matchesMistake(row, exceptSquares(mistakeFilter))),
    [all, mistakeFilter],
  )

  /* what the second pass has been over, which a column drawn from it has to say */
  const read = useMemo(() => readCount(rows), [rows])

  const search = useMemo(() => writeFilters(filters), [filters])
  // the moves rows go along too: Learn reads the same ones, and waits for Apply
  const learnHref = useMemo(() => {
    const query = new URLSearchParams(search.replace(/^\?/, ''))
    Object.entries(writeMoveFilter(mistakeFilter)).forEach(([key, value]) => query.set(key, value))
    const text = query.toString()
    return `/learn${text ? `?${text}` : ''}`
  }, [search, mistakeFilter])
  /* the row being edited, over the game as it stands now, so a save shows straight away */
  const editingRow = useMemo(() => {
    if (!editing) return null
    const game = (games ?? []).find(entry => entry.id === editing.game.id) ?? editing.game
    return { ...editing, game }
  }, [editing, games])

  if (loadError) return <LoadError message={loadError} onRetry={() => load()} />
  if (!games) return <Spinner />

  const toggleSquare = (square: string) =>
    setMistakeFilter(current => ({ ...current, squares: toggleIn(current.squares, square) }))

  return (
    <>
      <FilterPanel
        filters={filters}
        setFilters={setFilters}
        patch={patch}
        games={games}
        scoped={scoped}
        allNodes={allNodes}
        openings={openings}
        openingTags={openingTags}
        availableControls={availableControls}
        path={path}
        refresh={refresh}
        refreshing={refreshing}
        arrivals={arrivals}
        extraActive={activeMoveRows(mistakeFilter)}
        extraPills={moveFilterPills(mistakeFilter, setMistakeFilter)}
        onReset={() => {
          setFilters(DEFAULT_FILTERS)
          setMistakeFilter(NO_MISTAKE_FILTER)
        }}
        extraTitle="Moves"
        extra={<MoveFilterRows facts={all} filter={mistakeFilter} onChange={setMistakeFilter} noun="mistake" />}
      />

      <MistakeHeatmap
        rows={heatRows}
        selected={mistakeFilter.squares}
        onToggle={toggleSquare}
        onClear={() => setMistakeFilter(current => ({ ...current, squares: [] }))}
      />

      <AccuracyPanel games={scoped} />

      <VerdictPanel
        userId={userId}
        games={scoped}
        onJudged={judged =>
          setGames(prev => (prev ?? []).map(game => (game.id === judged.id ? judged : game)))
        }
      />

      <ReviewPanel
        patternTags={patternTagList}
        games={scoped}
        activeTag={filters.tag}
        onPickTag={value => patch({ tag: value })}
        hrefFor={game => withFrom(`/games/${game.id}${search}`, '/mistakes')}
        drillHref={learnHref}
      />

      <Panel
        id="mistake-list"
        title="Every mistake"
        actions={
          <Link href={learnHref} className={BUTTON_OUTLINE}>
            Practise in Learn
          </Link>
        }
        meta={
          <span title="The second pass reads the marked moves one at a time. What it has not read carries no descriptor — Read more on the panel above.">
            {rows.length}
            {rows.length === all.length ? '' : ` of ${all.length}`}
            <span className="text-zinc-600"> · {read} read</span>
          </span>
        }
      >
        {rows.length === 0 ? (
          <p className="text-sm text-zinc-600">
            Nothing marked in this slice. Analyse some games, or widen the filters.
          </p>
        ) : (
          <>
            {/* defines the symbols every row's <use> points at; draws nothing itself */}
            <PieceSprites />

            {/* flush in the panel, like the other wide tables */}
            <div className="-mx-5 flex flex-col divide-y divide-zinc-800/70">
              {rows.slice(0, limit).map(row => (
                <div key={`${row.game.id}:${row.ply}`} className="flex items-center hover:bg-zinc-800/50 transition-colors">
                <Link
                  href={withFrom(`/games/${row.game.id}${search}`, '/mistakes')}
                  /*
                    A flex row with a fixed-width cluster on the left rather than a grid:
                    the columns still line up, because each of those is a fixed width, and
                    what wants to disappear at a narrower window can simply be hidden
                    without a second grid template to keep in step with the first.

                    The order is what you are scanning for. The piece and the move say
                    WHAT, the evaluation says what it cost, the clock says how long you
                    took over it and the band says where you were standing — those five
                    are the row. Who you were playing and when are how you find the game
                    again afterwards, so they go right, small, and out of the way.
                  */
                  className="flex-1 min-w-0 flex max-sm:flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-0.5 pl-5 pr-2 py-2"
                >
                  <PieceIcon piece={row.piece} color={row.game.color} />

                  <span className="font-mono text-sm text-zinc-200 whitespace-nowrap w-[6.5rem] shrink-0">
                    {row.moveNumber}
                    {row.game.color === 'white' ? '.' : '…'} {row.san}
                    <span className={markColor(row.tag)}>{row.tag}</span>
                  </span>

                  <span
                    className="max-sm:hidden text-xs font-mono px-1.5 py-0.5 rounded text-center w-9 shrink-0"
                    style={{ background: `${markTint(row.tag)}22`, color: markTint(row.tag) }}
                    title={`Landed on ${row.square}`}
                  >
                    {row.square}
                  </span>

                  {/* what it cost, which is the figure the row is about */}
                  <span className="font-mono text-sm tabular-nums whitespace-nowrap sm:w-[7rem] shrink-0">
                    <span className="text-zinc-400">
                      {formatEval(row.cpBefore, row.game.color)}
                    </span>
                    <span className="text-zinc-600"> → </span>
                    <span className={markColor(row.tag)}>
                      {formatEval(row.cpAfter, row.game.color)}
                    </span>
                  </span>

                  {/* and how long you took over it */}
                  <span
                    className="hidden sm:block text-sm tabular-nums text-zinc-400 whitespace-nowrap w-[4.5rem] shrink-0"
                    title="Time spent on this move"
                  >
                    {row.think === null ? '—' : formatDuration(row.think)}
                  </span>

                  <span
                    className={`hidden md:block text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded border text-center w-[4.75rem] shrink-0 ${STANDING_BADGE[row.stood]}`}
                    title={`You were ${STANDING_LABEL[row.stood]} before this move`}
                  >
                    {STANDING_LABEL[row.stood]}
                  </span>

                  <Reading row={row} />

                  {/* a line of its own on a phone, where the row has no width left for it */}
                  <span className="sm:ml-auto text-xs text-zinc-600 min-w-0 truncate sm:text-right max-sm:basis-full max-sm:pl-8">
                    {row.think !== null && (
                      <span className="sm:hidden">{formatDuration(row.think)} · </span>
                    )}
                    vs {row.game.opponent}
                    <span className="text-zinc-700">
                      {' '}
                      · {new Date(row.game.playedAt).toLocaleDateString()}
                    </span>
                  </span>
                </Link>
                {/* the drill over this row's game, with nothing dealt yet */}
                <Link
                  href={`/learn?game=${encodeURIComponent(row.game.id)}`}
                  title="Learn from this game"
                  aria-label={`Learn from the game against ${row.game.opponent}`}
                  className="shrink-0 mr-1.5 w-10 h-10 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-lg border border-zinc-800 text-zinc-500 hover:border-zinc-600 hover:text-zinc-200 transition-colors"
                >
                  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <circle cx="12" cy="12" r="8" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                </Link>
                {/* outside the link: editing the write-up is not opening the game */}
                <button
                  type="button"
                  onClick={() => setEditing(row)}
                  title={row.reviewed || row.starred ? 'Edit the write-up' : 'Write it up'}
                  aria-label={`Edit the write-up of ${row.san}`}
                  className={`shrink-0 mr-3 w-10 h-10 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-lg border transition-colors ${
                    row.reviewed
                      ? 'border-sky-500/40 text-sky-300 hover:border-sky-400'
                      : 'border-zinc-800 text-zinc-500 hover:border-zinc-600 hover:text-zinc-200'
                  }`}
                >
                  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 20h4L19 9l-4-4L4 16z" />
                  </svg>
                </button>
                </div>
              ))}
            </div>

            {rows.length > limit && (
              <button
                onClick={() => setLimit(current => current + PAGE_SIZE)}
                className="self-start text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
              >
                Show {Math.min(PAGE_SIZE, rows.length - limit)} more
              </button>
            )}
          </>
        )}
      </Panel>
      <MistakeEditDialog
        userId={userId}
        row={editingRow}
        tagGroups={vocabulary}
        patternTags={patternTagList}
        onClose={() => setEditing(null)}
        onReviewed={(gameId, review) =>
          setGames(prev =>
            (prev ?? []).map(game =>
              game.id === gameId ? ({ ...game, review: review ?? undefined } as GameRecord) : game,
            ),
          )
        }
      />
    </>
  )
}

export default function MistakesPage() {
  return (
    <PageShell title="Mistakes" wide>
      {user => (
        <Suspense fallback={<Spinner />}>
          <MistakesBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
