'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import Chip from '@/components/Chip'
import DrillCardView from '@/components/DrillCard'
import EngineModeToggle from '@/components/EngineMode'
import FilterPanel, { FilterGroup, FilterRow } from '@/components/FilterPanel'
import PageShell, { LoadError, Spinner, errorText } from '@/components/PageShell'
import { terminateEngine } from '@/lib/engine'
import { queueBusy } from '@/lib/analysis-queue'
import { timeControlsIn } from '@/lib/clocks'
import {
  ALL_OPENINGS,
  DEFAULT_FILTERS,
  UNCLASSIFIED_OPENING,
  readFilters,
  writeFilters,
  type Filters,
} from '@/lib/dashboard-filters'
import { getGames, getGuides, getOpenings } from '@/lib/firestore'
import { activeMarks, countBy, markTint } from '@/lib/mistakes'
import { buildOpeningTree, findPath, flattenTree } from '@/lib/opening'
import { arrivalCounts, positionKeyMap, scopeGames } from '@/lib/scope'
import { ARCS, ARC_LABEL } from '@/lib/shape'
import { STANDING_INK, STANDING_LABEL, STANDINGS } from '@/lib/verdict'
import {
  activeDrillRows,
  buildDrillCards,
  buildExerciseCards,
  drillProgress,
  exceptDrill,
  fromGuides,
  isDrillSource,
  matchesDrill,
  sheetsToDrill,
  shuffleByWeight,
  standingOfCard,
  toggleDrillRow,
  NO_DRILL_FILTER,
  type DrillFilter,
  type DrillSource,
} from '@/lib/drill'
import type { DrillStat, ExerciseGuide, GameRecord, OpeningLine } from '@/types/chess'

const SOURCES: { value: DrillSource; label: string; hint: string }[] = [
  {
    value: 'reviewed',
    label: 'from my reviews',
    hint: 'Positions you have taken apart and written alternatives for',
  },
  {
    value: 'starred',
    label: 'from my starred moves',
    hint: 'Only the reviewed moves you marked with a star as worth meeting again',
  },
  {
    value: 'all',
    label: 'from every flagged mistake',
    hint: 'Adds the blunders and mistakes you never got round to reviewing',
  },
  {
    value: 'exercises',
    label: 'from my solved exercises',
    hint: 'The positions off your coach’s sheets, once you have ticked them Solved',
  },
  {
    value: 'starred-sheets',
    label: 'from my starred sheets',
    hint: 'The same positions, narrowed to the sheets you starred on the guides page',
  },
]

function pct(part: number, whole: number): string {
  return whole === 0 ? '—' : `${Math.round((part / whole) * 100)}%`
}

function LearnBody({ userId }: { userId: string }) {
  const searchParams = useSearchParams()
  const [games, setGames] = useState<GameRecord[] | null>(null)
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [guides, setGuides] = useState<ExerciseGuide[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)

  const [source, setSource] = useState<DrillSource>(() => {
    const raw = searchParams.get('from')
    return raw && isDrillSource(raw) ? raw : 'reviewed'
  })
  const [filters, setFilters] = useState<Filters>(() => readFilters(searchParams))
  /**
   * The three this page adds, which narrow the **cards** rather than the games.
   *
   * They are deliberately not in the query string: the dashboard's filters are, because
   * the game view walks the same slice and a link has to restore it, and nothing else
   * reads a drill's own rows.
   */
  const [cardFilter, setCardFilter] = useState<DrillFilter>(NO_DRILL_FILTER)
  const [refreshing, setRefreshing] = useState(false)
  const [index, setIndex] = useState(0)
  /** This session's attempts, so answering never re-sorts the queue under you. */
  const [results, setResults] = useState<Record<string, DrillStat>>({})
  /*
    The deal. Held in state rather than drawn in the memo so that the order is a function
    of its inputs — the queue is read on every render, and an order that redrew itself
    would move the next card while you were looking at this one. Going round again takes
    a fresh one, which is what asking for another pass means.
  */
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 0x7fffffff))

  /** The dashboard's filters still apply, so you can drill one branch of the repertoire. */
  const search = useMemo(() => {
    const query = new URLSearchParams(writeFilters(filters).replace(/^\?/, ''))
    if (source !== 'reviewed') query.set('from', source)
    const text = query.toString()
    return text ? `?${text}` : ''
  }, [filters, source])

  const patch = useCallback((changes: Partial<Filters>) => {
    setFilters(prev => ({ ...prev, ...changes }))
    setIndex(0)
  }, [])

  useEffect(() => {
    window.history.replaceState(null, '', window.location.pathname + search)
  }, [search])

  /**
   * The worker holds a few megabytes of wasm; nothing needs it once you leave — unless
   * the queue is mid-game, which is the whole point of the queue living in a module.
   *
   * Unguarded, this did not merely stop the run: `terminateEngine` rejects the position
   * in flight with a plain error, so the queue recorded the game as **failed** and moved
   * on to kill the next one. Reading a game while its neighbours are analysing is the
   * normal thing to do while waiting, and in development it never even got that far —
   * StrictMode fires this cleanup on mount, so merely opening a game was enough.
   */
  useEffect(() => {
    return () => {
      if (!queueBusy()) terminateEngine()
    }
  }, [])

  const load = useCallback(
    (options?: { fresh: true }) =>
      Promise.all([
        getGames(userId, options),
        getOpenings(userId, options),
        // read from the server, like the guide page itself: a sheet is filled in on one
        // device and drilled on another, and the cache would hand back yesterday's
        getGuides(userId),
      ])
        .then(([loadedGames, loadedOpenings, loadedGuides]) => {
          setGames(loadedGames)
          setOpenings(loadedOpenings)
          setGuides(loadedGuides)
          setLoadError(null)
        })
        .catch(caught => setLoadError(errorText(caught, 'Could not load your games.'))),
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
  const availableControls = useMemo(() => timeControlsIn(games ?? []), [games])
  const keys = useMemo(() => positionKeyMap(games ?? []), [games])
  const path = useMemo(
    () =>
      filters.opening === ALL_OPENINGS || filters.opening === UNCLASSIFIED_OPENING
        ? []
        : findPath(tree, filters.opening),
    [tree, filters.opening],
  )
  const scoped = useMemo(
    () => scopeGames(games ?? [], tree, keys, filters),
    [games, tree, keys, filters],
  )
  const arrivals = useMemo(
    () => arrivalCounts(games ?? [], tree, keys, filters),
    [games, tree, keys, filters],
  )

  /*
   * Built once per selection; this session's answers are layered on top, not re-sorted.
   *
   * The exercises ignore the dashboard filters, and have to: those narrow a slice of
   * *games* by site, colour, clock and date, and a position off a coach's sheet has none
   * of them. Leaving them applied would have the sheet empty itself the moment you
   * narrowed to blitz.
   */
  /** A sheet's star narrows which of them are drilled; everything else here ignores it. */
  const sheets = useMemo(() => sheetsToDrill(guides, source), [guides, source])

  /**
   * Every card the source and the game filters allow, before this page's own rows.
   *
   * The chips are counted against this rather than against what they have narrowed to,
   * so each one says what pressing it would give you — the rule the mistakes page and
   * the patterns finder both follow.
   */
  const available = useMemo(
    () => (fromGuides(source) ? buildExerciseCards(sheets) : buildDrillCards(scoped, source)),
    [scoped, source, sheets],
  )

  /*
   * The deal is drawn from the **filtered** set, so narrowing deals a new queue rather
   * than skipping past cards in the old one — which would leave "position 7 of 40" on a
   * list of three.
   */
  const queue = useMemo(
    () => shuffleByWeight(available.filter(card => matchesDrill(card, cardFilter)), seed),
    [available, cardFilter, seed],
  )
  const cards = useMemo(
    () => queue.map(card => ({ ...card, stat: results[card.key] ?? card.stat })),
    [queue, results],
  )

  /** Each row counted with the OTHER rows in force but not its own. */
  const countsFor = useCallback(
    (row: keyof DrillFilter) =>
      available.filter(card => matchesDrill(card, exceptDrill(cardFilter, row))),
    [available, cardFilter],
  )
  const byStood = useMemo(
    () => countBy(countsFor('stood'), card => standingOfCard(card) ?? ''),
    [countsFor],
  )
  const byArc = useMemo(() => countBy(countsFor('arcs'), card => card.arc ?? ''), [countsFor])
  const byMark = useMemo(
    () => countBy(countsFor('marks'), card => card.playedTag ?? ''),
    [countsFor],
  )
  const marks = useMemo(() => activeMarks(), [])
  const activeRows = activeDrillRows(cardFilter)

  const toggle = useCallback(
    <K extends keyof DrillFilter>(row: K, value: DrillFilter[K][number]) => {
      setCardFilter(current => toggleDrillRow(current, row, value))
      setIndex(0)
    },
    [],
  )

  const progress = useMemo(() => drillProgress(cards), [cards])
  const answered = Object.values(results)
  const sessionCorrect = answered.filter(stat => stat.lastCorrect).length

  function restart() {
    setIndex(0)
    setResults({})
    setSeed(Math.floor(Math.random() * 0x7fffffff))
  }

  function pick(next: DrillSource) {
    setSource(next)
    setIndex(0)
  }

  /** How many cards the page's own rows took out, which is what the heading reports. */
  const narrowed = available.length - queue.length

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

  const current = cards[index] ?? null

  return (
    <>
      {/*
        The same panel the two dashboards draw, rather than a third idea of what a filter
        looks like — it reads and writes the same query string, so arriving here from the
        dashboard keeps the slice and going back keeps it too.

        Its own rows narrow the **cards**: where you stood when the move was played, what
        became of the game, and the mark. That pair is the one this page was missing —
        "the ones I was winning and threw" is the most useful sheet the drill can deal,
        and until now the only way to ask for it was to read the mistakes page and open
        the games by hand.

        Not offered on a source that comes off a coach's sheet: those positions have no
        site, no clock, no standing and no game graph, so every row would be a control
        that could only empty the list.
      */}
      {!fromGuides(source) && (
        <FilterPanel
          filters={filters}
          setFilters={next => {
            setFilters(next)
            setIndex(0)
          }}
          patch={patch}
          games={games}
          scoped={scoped}
          allNodes={allNodes}
          openings={openings}
          availableControls={availableControls}
          path={path}
          refresh={refresh}
          refreshing={refreshing}
          arrivals={arrivals}
          extraActive={activeRows}
          onReset={() => {
            setFilters(DEFAULT_FILTERS)
            setCardFilter(NO_DRILL_FILTER)
            setIndex(0)
          }}
          extra={
            <>
              <FilterGroup>Which positions</FilterGroup>

              <FilterRow
                label="Where I stood"
                title="The band you were in before the move — a narrow band is left more easily than a wide one, and winning and losing have no edge to fall through at all"
              >
                {STANDINGS.filter(standing => standing !== 'mate').map(standing => {
                  const count = byStood.get(standing) ?? 0
                  return (
                    <Chip
                      key={standing}
                      active={cardFilter.stood.includes(standing)}
                      onClick={() => toggle('stood', standing)}
                      disabled={count === 0}
                      title={`${count} position${count === 1 ? '' : 's'} played from ${STANDING_LABEL[standing]}`}
                    >
                      <span
                        className={cardFilter.stood.includes(standing) ? '' : STANDING_INK[standing]}
                      >
                        {STANDING_LABEL[standing]}
                      </span>
                    </Chip>
                  )
                })}
              </FilterRow>

              <FilterRow
                label="How the game went"
                title="What became of the game the position came out of, read off its own eval graph"
              >
                {ARCS.map(arc => {
                  const count = byArc.get(arc) ?? 0
                  return (
                    <Chip
                      key={arc}
                      active={cardFilter.arcs.includes(arc)}
                      onClick={() => toggle('arcs', arc)}
                      disabled={count === 0}
                      title={`${count} position${count === 1 ? '' : 's'} from a game you ${ARC_LABEL[arc]}`}
                    >
                      {ARC_LABEL[arc]}
                    </Chip>
                  )
                })}
              </FilterRow>

              <FilterRow label="Mark">
                {marks.map(mark => {
                  const count = byMark.get(mark) ?? 0
                  return (
                    <Chip
                      key={mark}
                      active={cardFilter.marks.includes(mark)}
                      onClick={() => toggle('marks', mark)}
                      disabled={count === 0}
                      title={`${count} position${count === 1 ? '' : 's'} the engine marked ${mark}`}
                    >
                      <span className={cardFilter.marks.includes(mark) ? '' : markTint(mark)}>
                        {mark}
                      </span>
                    </Chip>
                  )
                })}
              </FilterRow>
            </>
          }
        />
      )}

      <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex gap-1.5 flex-wrap">
            {SOURCES.map(option => (
              <Chip
                key={option.value}
                active={source === option.value}
                onClick={() => pick(option.value)}
                title={option.hint}
              >
                {option.label}
              </Chip>
            ))}
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <EngineModeToggle />
            {/*
              The filters narrow a slice of games by site, colour, clock and date, and a
              position off a coach's sheet has none of those — so the way to them is not
              offered on a source they cannot touch.
            */}
            {/*
              The filters are on this page now, so this points at the slice itself rather
              than at the controls — a link that only went to set them would be pointing
              at a panel directly above it.
            */}
            {!fromGuides(source) ? (
              <Link
                href={`/dashboard${writeFilters(filters)}`}
                className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
              >
                These games →
              </Link>
            ) : (
              <Link
                href="/guides"
                className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
              >
                The sheets →
              </Link>
            )}
          </div>
        </div>

        <p className="text-xs text-zinc-500">
          {progress.positions} position{progress.positions === 1 ? '' : 's'} from{' '}
          {/* the exercises are not drawn from the games, so they are not counted off them */}
          {fromGuides(source) ? (
            <>
              {sheets.length} sheet{sheets.length === 1 ? '' : 's'}
            </>
          ) : (
            <>
              {scoped.length} filtered game{scoped.length === 1 ? '' : 's'}
            </>
          )}
          {narrowed > 0 && (
            <>
              {' '}
              · <span className="text-zinc-400">{narrowed} set aside by the rows above</span>
            </>
          )}{' '}
          · {progress.tried} tried · {progress.sticking} sticking
          {answered.length > 0 && (
            <>
              {' '}
              · <span className="text-zinc-300">this session {sessionCorrect}/{answered.length}</span>
            </>
          )}
        </p>
      </section>

      {current ? (
        <DrillCardView
          key={current.key}
          userId={userId}
          card={current}
          position={index + 1}
          total={cards.length}
          onAnswered={(stat, correct) => {
            void correct
            setResults(prev => ({ ...prev, [current.key]: stat }))
          }}
          onNext={() => setIndex(value => value + 1)}
        />
      ) : cards.length === 0 ? (
        <div className="py-16 text-center text-zinc-500 flex flex-col items-center gap-2">
          <p>
            {source === 'starred-sheets'
              ? 'No starred sheets to drill yet.'
              : source === 'exercises'
              ? 'No solved exercises to drill yet.'
              : source === 'reviewed'
                ? 'No reviewed positions in this slice yet.'
                : source === 'starred'
                  ? 'No starred moves in this slice yet.'
                  : 'No flagged mistakes in this slice yet.'}
          </p>
          <p className="text-xs text-zinc-600">
            {source === 'starred-sheets' ? (
              <>
                Star a{' '}
                <Link href="/guides" className="underline">
                  sheet
                </Link>{' '}
                to drill it on its own — the star is on the sheet rather than the position,
                since the sheet is what you pick between.
              </>
            ) : source === 'exercises' ? (
              <>
                Work one out on a{' '}
                <Link href="/guides" className="underline">
                  sheet
                </Link>{' '}
                and tick it Solved — an exercise you have not done yet would only be
                spoiled by turning up here.
              </>
            ) : source === 'reviewed' ? (
              <>
                Take a game apart on the{' '}
                <Link href={`/dashboard${writeFilters(filters)}`} className="underline">
                  dashboard
                </Link>
                , or drill from every flagged mistake instead.
              </>
            ) : source === 'starred' ? (
              <>
                Star a move while you are reviewing a game — the ones worth meeting again,
                which is you writing yourself a sheet out of your own games.
              </>
            ) : (
              <>
                Run the engine over a slice of games from the{' '}
                <Link href={`/dashboard${writeFilters(filters)}`} className="underline">
                  dashboard
                </Link>{' '}
                first.
              </>
            )}
          </p>
        </div>
      ) : (
        <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col gap-3 items-start">
          <h2 className="font-semibold text-sm">That is the lot</h2>
          <p className="text-sm text-zinc-400">
            {answered.length > 0
              ? `You found something that holds in ${sessionCorrect} of ${answered.length}.`
              : 'Nothing attempted this time.'}
          </p>
          <button
            onClick={restart}
            className="px-4 py-2 text-sm font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors"
          >
            Go round again
          </button>
        </section>
      )}

      {progress.byTag.length > 0 && (
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="font-semibold text-sm">What is sticking</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Your drill record by the tags you gave these mistakes, worst first. A tag you keep
              missing is the one worth studying away from the board.
            </p>
          </div>

          <div className="flex flex-col">
            <div className="grid grid-cols-[1fr_4rem_4rem_4rem] gap-2 px-2 pb-1.5 text-xs uppercase tracking-wide text-zinc-500 border-b border-zinc-800">
              <span>Opening</span>
              <span className="text-right">Found</span>
              <span className="text-right">Tries</span>
              <span className="text-right">New</span>
            </div>
            {progress.byTag.map(score => (
              <div
                key={score.tag}
                className="grid grid-cols-[1fr_4rem_4rem_4rem] gap-2 px-2 py-2 text-sm border-b border-zinc-800/60"
              >
                <span className="text-zinc-100 min-w-0 truncate">{score.tag}</span>
                <span
                  className={`text-right tabular-nums ${
                    score.attempts === 0
                      ? 'text-zinc-600'
                      : score.correct / score.attempts < 0.5
                        ? 'text-red-400'
                        : 'text-emerald-400'
                  }`}
                >
                  {pct(score.correct, score.attempts)}
                </span>
                <span className="text-right tabular-nums text-zinc-400">{score.attempts}</span>
                <span className="text-right tabular-nums text-zinc-600">{score.untried}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

export default function LearnPage() {
  return (
    <PageShell title="Learn from your mistakes" tab="Learn" wide>
      {user => (
        <Suspense
          fallback={
            <div className="py-16 flex justify-center">
              <Spinner size="w-6 h-6" />
            </div>
          }
        >
          <LearnBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
