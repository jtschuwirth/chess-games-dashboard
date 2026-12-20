'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import Chip from '@/components/Chip'
import DrillCardView from '@/components/DrillCard'
import FilterPanel, { FilterFrame, FilterRow, LABEL, Segmented } from '@/components/FilterPanel'
import MoveFilterRows from '@/components/MoveFilterRows'
import PlayFromHere from '@/components/PlayFromHere'
import TagFilterRows from '@/components/TagFilterRows'
import PageShell, { LoadError, Spinner, errorText } from '@/components/PageShell'
import { terminateEngine } from '@/lib/engine'
import { queueBusy } from '@/lib/analysis-queue'
import { timeControlsIn } from '@/lib/clocks'
import {
  ALL_OPENINGS,
  DEFAULT_FILTERS,
  UNCLASSIFIED_OPENING,
  patchFilters,
  readFilters,
  writeFilters,
  type Filters,
} from '@/lib/dashboard-filters'
import {
  getGames,
  getGuides,
  getOpenings,
  getPatterns,
  getTagGroups,
  saveExercisePractice,
  savePracticeGame,
} from '@/lib/firestore'
import { useVocabulary } from '@/lib/use-vocabulary'
import {
  NO_MISTAKE_FILTER,
  activeMoveRows,
  readMoveFilter,
  writeMoveFilter,
  type MistakeFilter,
  type MoveFacts,
  type Tri,
} from '@/lib/mistakes'
import { buildOpeningTree, findPath, flattenTree } from '@/lib/opening'
import { patternTags } from '@/lib/pattern'
import { withTry } from '@/lib/practice'
import { arrivalCounts, positionKeyMap, scopeGames } from '@/lib/scope'
import {
  DEFAULT_EXERCISE_FILTER,
  DRILL_PRESETS,
  RECORD_HINT,
  RECORD_LABEL,
  RECORD_STATES,
  buildDrillCards,
  dealCard,
  buildExerciseCards,
  drillProgress,
  inRecordState,
  isDrillSource,
  matchesDrill,
  matchesPreset,
  matchesRecord,
  readExerciseFilter,
  readRecordFilter,
  shuffleByWeight,
  writeExerciseFilter,
  type DrillPreset,
  type DrillSource,
  type ExerciseFilter,
  type RecordState,
} from '@/lib/drill'
import { tagName, type TagGroup } from '@/lib/tags'
import type {
  DrillStat,
  ExerciseGuide,
  GameRecord,
  GameReview,
  OpeningLine,
  PatternRecord,
} from '@/types/chess'
import Button from '@/components/Button'

/** The cards with what has been answered since the games were read laid over them. */
function withRecord<T extends { key: string; stat: DrillStat | null }>(
  cards: T[],
  record: Record<string, DrillStat>,
): T[] {
  return cards.map(card => (record[card.key] ? { ...card, stat: record[card.key] } : card))
}

function pct(part: number, whole: number): string {
  return whole === 0 ? '—' : `${Math.round((part / whole) * 100)}%`
}

function LearnBody({ userId }: { userId: string }) {
  const searchParams = useSearchParams()
  const [games, setGames] = useState<GameRecord[] | null>(null)
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [guides, setGuides] = useState<ExerciseGuide[]>([])
  const [patterns, setPatterns] = useState<PatternRecord[]>([])
  const [vocabulary, setVocabulary] = useState<TagGroup[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)

  const [source, setSource] = useState<DrillSource>(() => {
    const raw = searchParams.get('drill')
    return raw && isDrillSource(raw) ? raw : 'games'
  })
  const [filters, setFilters] = useState<Filters>(() => readFilters(searchParams))
  /**
   * The three this page adds, which narrow the **cards** rather than the games.
   *
   * They sit in the query string beside the dashboard's, so a reload keeps them.
   */
  const [cardFilter, setCardFilter] = useState<MistakeFilter>(() =>
    readMoveFilter(new URLSearchParams(searchParams.toString())),
  )
  /** The exercises' own rows, which stand in for the two panels above on that source. */
  const [exerciseFilter, setExerciseFilter] = useState<ExerciseFilter>(() =>
    readExerciseFilter(new URLSearchParams(searchParams.toString())),
  )
  /** Your own record on a position: new, wrong last time, often wrong. Asked of either source. */
  const [recordFilter, setRecordFilter] = useState<RecordState[]>(() =>
    readRecordFilter(new URLSearchParams(searchParams.toString())),
  )
  /**
   * **What is being drilled, as against what the panel is set to.**
   *
   * Every other filter panel in this app applies as you press, and that is right where
   * the thing being narrowed is a list: you press, the list is shorter, you look. A
   * drill is not a list — it is a deal, and a deal re-drawn on every press moves the
   * card you are in the middle of. So the panel edits a draft and **Apply** commits it:
   * the queue, the address bar and the position you are on all move together, once.
   *
   * The rows above still count against the draft, so a chip says what pressing Apply
   * would give you rather than what the deal in front of you holds.
   */
  /*
    Null until Apply is pressed, even when the address carries a slice: the page opens on
    the panel alone, because dealing is the wait on the way in and the address is the
    panel, not a deal.
  */
  const [applied, setApplied] = useState<{
    source: DrillSource
    filters: Filters
    cards: MistakeFilter
    exercises: ExerciseFilter
    record: RecordState[]
    /** Your record as it stood at the deal, so answering a card never drops it from the queue. */
    stats: Record<string, DrillStat>
  } | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [index, setIndex] = useState(0)
  /**
   * Reviews written from the drill, laid over the games rather than into them.
   *
   * Writing one back into `games` would rebuild the deal — a write-up is what puts a
   * position in the `reviewed` source, so the queue would gain or lose a card and
   * every later one would shift under the card you are looking at. The session's
   * answers are layered the same way and for the same reason; the next load picks
   * these up as ordinary reviews.
   */
  const [reviews, setReviews] = useState<Record<string, GameReview | null>>({})
  /** This session's attempts, so answering never re-sorts the queue under you. */
  const [results, setResults] = useState<Record<string, DrillStat>>({})
  /**
   * Every answer since the games were read. `results` is this round's score and starts
   * over with it; this does not, or a second round would count from the stale record.
   */
  const [stats, setStats] = useState<Record<string, DrillStat>>({})
  /*
    The deal. Held in state rather than drawn in the memo so that the order is a function
    of its inputs — the queue is read on every render, and an order that redrew itself
    would move the next card while you were looking at this one. Going round again takes
    a fresh one, which is what asking for another pass means.
  */
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 0x7fffffff))

  /**
   * The slice in the path, the drill's own rows included — the **panel**, written as you
   * press, like the dashboard's. A reload or a link restores the panel; Apply still deals.
   */
  const search = useMemo(() => {
    const query = new URLSearchParams(writeFilters(filters).replace(/^\?/, ''))
    if (source !== 'games') query.set('drill', source)
    const own = source === 'games' ? writeMoveFilter(cardFilter) : writeExerciseFilter(exerciseFilter)
    Object.entries(own).forEach(([key, value]) => query.set(key, value))
    if (recordFilter.length > 0) query.set('record', recordFilter.join(','))
    const text = query.toString()
    return text ? `?${text}` : ''
  }, [filters, source, cardFilter, exerciseFilter, recordFilter])

  const patch = useCallback((changes: Partial<Filters>) => {
    setFilters(prev => patchFilters(prev, changes))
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

  const openingTags = useVocabulary(userId, 'openings')

  const load = useCallback(
    (options?: { fresh: true }) =>
      Promise.all([
        getGames(userId, options),
        getOpenings(userId, options),
        // read from the server, like the guide page itself: a sheet is filled in on one
        // device and drilled on another, and the cache would hand back yesterday's
        getGuides(userId),
        // the vocabulary and your write-ups, because a mistake can be written up here
        getPatterns(userId, options),
        getTagGroups(userId),
      ])
        .then(([loadedGames, loadedOpenings, loadedGuides, loadedPatterns, loadedTags]) => {
          setGames(loadedGames)
          setOpenings(loadedOpenings)
          setGuides(loadedGuides)
          setPatterns(loadedPatterns)
          setVocabulary(loadedTags)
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
  /**
   * Every card the source and the game filters allow, before this page's own rows.
   *
   * The chips are counted against this rather than against what they have narrowed to,
   * so each one says what pressing it would give you — the rule the mistakes page and
   * the patterns finder both follow.
   */
  const built = useMemo(
    () =>
      source === 'exercises'
        ? buildExerciseCards(guides, exerciseFilter)
        : buildDrillCards(scoped),
    [scoped, source, guides, exerciseFilter],
  )
  const available = useMemo(() => withRecord(built, stats), [built, stats])
  // each side counted with the other in force, so a chip says what pressing it would give
  const facts = useMemo(
    () =>
      available.flatMap(card =>
        card.facts && matchesRecord(card.stat, recordFilter) ? [card.facts] : [],
      ) as MoveFacts[],
    [available, recordFilter],
  )
  const inRows = useMemo(
    () => (source === 'exercises' ? available : available.filter(card => matchesDrill(card, cardFilter))),
    [available, cardFilter, source],
  )

  /*
   * The deal, built from the **applied** slice rather than from the panel — the same
   * derivation again, over the committed values. It is a second pass over the games and
   * it is worth it: the alternative is a snapshot held in state, which is one more copy
   * of the truth to keep in step.
   *
   * Drawn from the filtered set, so narrowing deals a new queue rather than skipping
   * past cards in the old one — which would leave "position 7 of 40" on a list of three.
   */
  const dealtScoped = useMemo(
    () => (applied ? scopeGames(games ?? [], tree, keys, applied.filters) : []),
    [games, tree, keys, applied],
  )
  const dealt = useMemo(
    () =>
      !applied
        ? []
        : applied.source === 'exercises'
          ? buildExerciseCards(guides, applied.exercises)
          : buildDrillCards(dealtScoped),
    [dealtScoped, applied, guides],
  )
  const queue = useMemo(
    () =>
      applied
        ? shuffleByWeight(
            withRecord(dealt, applied.stats).filter(
              card =>
                matchesRecord(card.stat, applied.record) &&
                (applied.source === 'exercises' || matchesDrill(card, applied.cards)),
            ),
            seed,
          )
        : [],
    [dealt, applied, seed],
  )
  const dealtSheets = useMemo(() => new Set(dealt.map(card => card.gameId)).size, [dealt])
  const cards = useMemo(() => withRecord(queue, stats), [queue, stats])

  /** The tags the exercises carry under the other two rows, for the tag chips to count. */
  const exerciseTags = useMemo(
    () => buildExerciseCards(guides, { ...exerciseFilter, tags: [] }).map(card => card.tags),
    [guides, exerciseFilter],
  )

  /** Each row counted with the OTHER rows in force but not its own. */
  const activeRows = source === 'games' ? activeMoveRows(cardFilter) : 0
  const patternTagList = useMemo(() => patternTags(patterns), [patterns])
  const gameById = useMemo(
    () => new Map((games ?? []).map(game => [game.id, game] as const)),
    [games],
  )
  const next = cards[index] ?? null
  // only the card on screen needs its position, so only its game is replayed
  const current = useMemo(() => next && dealCard(next, gameById.get(next.gameId)), [next, gameById])
  /** The game the card came out of, or the sheet a coach's exercise did. */
  const currentGame = next ? gameById.get(next.gameId) : undefined
  const currentGuide = guides.find(guide => guide.id === next?.gameId)
  const currentLine = useMemo(() => currentGame?.moves.slice(0, next?.ply) ?? [], [currentGame, next])

  /**
   * Everything a preset sets, in one press — see `DRILL_PRESETS`.
   *
   * It sets the **draft** like any other row, rather than dealing on the spot: a preset
   * is three controls moved at once, and a press that re-dealt would make it the one
   * control on the panel that behaves differently from the ones it is setting.
   */
  const apply = useCallback((preset: DrillPreset) => {
    setSource('games')
    setFilters(preset.filters)
    setCardFilter(preset.cards)
    setRecordFilter([])
  }, [])

  /** Commit the panel: the queue, the address bar and the card you are on, together. */
  const [dealing, startDealing] = useTransition()
  /**
   * Whether the filters are showing, on a screen too narrow for them *and* the position.
   *
   * Stacked, the board began four thousand pixels down. So there it is one or the other:
   * Apply puts the filters away, and one press brings them back. On a wide screen both
   * are always drawn and nothing reads this.
   */
  const [filtering, setFiltering] = useState(true)
  const applyFilters = useCallback(() => {
    // a transition, so the button says it is working before the deal holds the page up
    startDealing(() => {
      setApplied({ source, filters, cards: cardFilter, exercises: exerciseFilter, record: recordFilter, stats })
      setIndex(0)
      setFiltering(false)
    })
  }, [source, filters, cardFilter, exerciseFilter, recordFilter, stats])

  /*
    A new card starts at its board, not wherever the last answer had been scrolled to. The
    bar is drawn only on a narrow screen, so on a wide one this scrolls nothing.
  */
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!filtering) top.current?.scrollIntoView({ block: 'start' })
  }, [filtering, index])

  const progress = useMemo(() => drillProgress(cards), [cards])
  const answered = Object.values(results)
  const sessionCorrect = answered.filter(stat => stat.lastCorrect).length

  function restart() {
    setIndex(0)
    setResults({})
    // dealt against what you know now, so "wrong last time" is only what is still wrong
    setApplied(current => current && { ...current, stats })
    setSeed(Math.floor(Math.random() * 0x7fffffff))
  }


  /**
   * What the drill is reading, in the one unit this page counts in.
   *
   * Read off what is **applied** rather than off the panel, because it is a statement
   * about the deal in front of you — the panel's own figure is the Apply button's.
   */
  const readout = !applied ? (
    <>nothing dealt yet</>
  ) : (
    <>
      {progress.positions} position{progress.positions === 1 ? '' : 's'} ·{' '}
      {applied.source === 'exercises'
        ? `${dealtSheets} sheet${dealtSheets === 1 ? '' : 's'}`
        : `${dealtScoped.length} game${dealtScoped.length === 1 ? '' : 's'}`}
    </>
  )

  /** What Apply would deal, which is what the button says and what the rows narrow to. */
  const pending = useMemo(
    () => inRows.filter(card => matchesRecord(card.stat, recordFilter)).length,
    [inRows, recordFilter],
  )
  const narrowed = available.length - pending
  /** Whether the panel has been moved off what is being drilled. */
  const dirty =
    !applied ||
    source !== applied.source ||
    writeFilters(filters) !== writeFilters(applied.filters) ||
    JSON.stringify(cardFilter) !== JSON.stringify(applied.cards) ||
    JSON.stringify(exerciseFilter) !== JSON.stringify(applied.exercises) ||
    recordFilter.join() !== applied.record.join()

  const revert = () => {
    if (!applied) return
    setSource(applied.source)
    setFilters(applied.filters)
    setCardFilter(applied.cards)
    setExerciseFilter(applied.exercises)
    setRecordFilter(applied.record)
  }
  const applyLabel = (
    <>
      {dealing && (
        <span
          aria-hidden="true"
          className="w-4 h-4 rounded-full border-2 border-emerald-950/30 border-t-emerald-950 animate-spin"
        />
      )}
      {dealing ? 'Dealing…' : dirty ? `Apply · ${pending} position${pending === 1 ? '' : 's'}` : 'Applied'}
    </>
  )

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

  /** A sheet row: whether the sheet is starred, whether the exercise is ticked. */
  const exerciseRow = (row: 'sheet' | 'solved', label: string, yes: string, no: string) => (
    <FilterRow label={label}>
      <Segmented
        label={label}
        options={(['any', 'yes', 'no'] as Tri[]).map(value => ({
          value,
          label: value === 'any' ? 'Any' : value === 'yes' ? yes : no,
        }))}
        value={exerciseFilter[row]}
        onChange={value => setExerciseFilter(current => ({ ...current, [row]: value }))}
      />
    </FilterRow>
  )

  return (
    <>
      {!filtering && (
        <div ref={top} className="lg:hidden scroll-mt-4 flex items-center justify-between gap-3">
          <span className="text-[13px] text-zinc-400 tabular-nums min-w-0 truncate">{readout}</span>
          <button
            type="button"
            onClick={() => setFiltering(true)}
            className="h-9 px-3 shrink-0 rounded-lg border border-zinc-700 text-[13px] font-medium text-zinc-200"
          >
            Change filters
          </button>
        </div>
      )}

      <div className={`flex-col gap-4 sm:gap-6 ${filtering ? 'flex' : 'hidden lg:flex'}`}>
      {/*
        **Where the positions come from is the first question, and it decides the rest.**
        Your games are narrowed by the games panel and the moves panel; a coach's sheet has
        no site, clock, date or move facts, so on that side both give way to a panel of
        its own — the sheet's star and the exercise's tick.
      */}
      <div className="flex flex-wrap items-center gap-3">
        <span className={LABEL}>Drill from</span>
        <div className="w-full sm:w-80">
          <Segmented
            label="Drill from"
            options={[
              { value: 'games' as DrillSource, label: 'My games' },
              { value: 'exercises' as DrillSource, label: 'Exercises' },
            ]}
            value={source}
            onChange={setSource}
          />
        </div>
      </div>

      {/*
        Not a row of the moves panel: that one is shared with the mistakes page and asks
        about the move, where this asks about you and the drill, whichever source is on.
      */}
      <FilterFrame
        id="filters-record"
        title="Your record"
        icon="record"
        subtitle={
          recordFilter.length > 0
            ? recordFilter.map(state => RECORD_LABEL[state]).join(' or ')
            : 'How you did on these positions before'
        }
        onReset={recordFilter.length > 0 ? () => setRecordFilter([]) : undefined}
      >
        <div className="flex gap-2 flex-wrap">
          {RECORD_STATES.map(state => {
            const on = recordFilter.includes(state)
            const count = inRows.filter(card => inRecordState(card.stat, state)).length
            return (
              <Chip
                key={state}
                active={on}
                disabled={count === 0 && !on}
                title={`${RECORD_HINT[state]} — ${count} position${count === 1 ? '' : 's'}`}
                onClick={() =>
                  setRecordFilter(current =>
                    RECORD_STATES.filter(other => (other === state) !== current.includes(other)),
                  )
                }
              >
                {RECORD_LABEL[state]}
              </Chip>
            )
          })}
        </div>
      </FilterFrame>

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
        scope={source === 'games'}
        count={readout}
        extraActive={activeRows}
        onReset={() => {
          setFilters(DEFAULT_FILTERS)
          setCardFilter(NO_MISTAKE_FILTER)
          setExerciseFilter(DEFAULT_EXERCISE_FILTER)
          setRecordFilter([])
        }}
        extraTitle={source === 'games' ? 'Moves' : 'Exercises'}
        extraAbove={
          source !== 'games' ? undefined : (
            <>
              <span
                className="inline-flex items-center gap-1.5 mr-1 text-xs font-medium text-zinc-500"
                title="A whole set of rows in one press — the games and the moves together"
              >
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 3h12v18l-6-4-6 4z" />
                </svg>
                Saved slices
              </span>
              {DRILL_PRESETS.map(preset => (
                <Chip
                  key={preset.id}
                  active={recordFilter.length === 0 && matchesPreset(preset, source, filters, cardFilter)}
                  onClick={() => apply(preset)}
                  title={preset.hint}
                >
                  {preset.label}
                </Chip>
              ))}
            </>
          )
        }
        extra={
          source === 'games' ? (
            <MoveFilterRows facts={facts} filter={cardFilter} onChange={setCardFilter} noun="position" />
          ) : (
            <>
              {exerciseRow('sheet', 'Sheet', 'Starred', 'Not starred')}
              {exerciseRow('solved', 'Exercise', 'Solved', 'Not solved')}
              <TagFilterRows
                tagged={exerciseTags}
                picked={exerciseFilter.tags}
                onChange={tags => setExerciseFilter(current => ({ ...current, tags }))}
                noun="exercise"
              />
              <Link
                href="/guides"
                className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
              >
                The sheets →
              </Link>
            </>
          )
        }
        startOpen
        footer={
          <div className={`flex-col gap-2 ${applied ? 'flex' : 'hidden lg:flex'}`}>
            {/*
              **Apply, because a deal is not a list.** Every other panel in this app
              narrows as you press, which is right when what is being narrowed is a list
              you are looking at. Here the press would re-deal, and the card you are in
              the middle of would be replaced by whichever one the new shuffle put first.
              So the rows are a draft and this commits them — the queue, the address bar
              and the position you are on, together.
            */}
            <div className="hidden lg:flex items-center gap-3">
              <button
                onClick={applyFilters}
                disabled={!dirty || dealing}
                aria-busy={dealing}
                className="h-10 px-5 inline-flex items-center gap-2 text-sm font-semibold bg-emerald-400 text-emerald-950 rounded-[10px] hover:bg-emerald-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {applyLabel}
              </button>
              {dirty && applied && (
                <button
                  onClick={revert}
                  className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
                >
                  back to what you are drilling
                </button>
              )}
            </div>

            {applied && <p className="text-xs text-zinc-500">
              {progress.tried} tried · {progress.sticking} sticking
              {narrowed > 0 && (
                <>
                  {' '}
                  · <span className="text-zinc-400">{narrowed} set aside by the rows above</span>
                </>
              )}
              {answered.length > 0 && (
                <>
                  {' '}
                  ·{' '}
                  <span className="text-zinc-300">
                    this session {sessionCorrect}/{answered.length}
                  </span>
                </>
              )}
            </p>}
          </div>
        }
      />

      {/* within reach of a thumb wherever you are in the rows, rather than at the foot of them */}
      <div className="lg:hidden sticky bottom-0 z-20 -mx-4 -mb-4 px-4 py-3 flex gap-2 bg-zinc-950 border-t border-zinc-800">
        {applied && (
          <button
            type="button"
            onClick={() => {
              revert()
              setFiltering(false)
            }}
            className={`h-11 px-4 rounded-[10px] border border-zinc-700 text-sm font-medium text-zinc-200 ${dirty ? '' : 'flex-1'}`}
          >
            {dirty ? 'Cancel' : 'Back to the position'}
          </button>
        )}
        {dirty && (
          <button
            type="button"
            onClick={applyFilters}
            disabled={dealing}
            aria-busy={dealing}
            className="h-11 flex-1 inline-flex items-center justify-center gap-2 text-sm font-semibold bg-emerald-400 text-emerald-950 rounded-[10px] disabled:opacity-40"
          >
            {applyLabel}
          </button>
        )}
      </div>
      </div>

      <div className={`flex-col gap-4 sm:gap-6 ${filtering ? 'hidden lg:flex' : 'flex'}`}>
      {!applied ? null : next && !current ? (
        <div className="flex items-center gap-3 text-sm text-zinc-500">
          That game&apos;s moves could not be read.
          <Button onClick={() => setIndex(prev => prev + 1)}>Next position</Button>
        </div>
      ) : current ? (
        <DrillCardView
          key={current.key}
          userId={userId}
          card={current}
          position={index + 1}
          total={cards.length}
          review={
            current.gameId in reviews
              ? reviews[current.gameId]
              : (currentGame?.review ?? null)
          }
          tagGroups={vocabulary}
          patternTags={patternTagList}
          onAnswered={(stat, correct) => {
            void correct
            setResults(prev => ({ ...prev, [current.key]: stat }))
            setStats(prev => ({ ...prev, [current.key]: stat }))
          }}
          onReviewed={next => setReviews(prev => ({ ...prev, [current.gameId]: next }))}
          analysis={currentGame?.analysis}
          playFromHere={answerShown => (
            <PlayFromHere
              practice={currentGame?.practice ?? currentGuide?.practice}
              color={current.color}
              opponentRating={currentGame?.opponentRating}
              startFen={currentGame ? undefined : current.fen}
              line={currentLine}
              cp={answerShown ? current.cpBefore : null}
              // a try changes nothing the deal is made from, so it can go into the lists
              onPlayed={played => {
                if (currentGame) {
                  setGames(list => withTry(list ?? [], currentGame.id, played))
                  return savePracticeGame(userId, currentGame.id, played)
                }
                setGuides(list => withTry(list, current.gameId, played))
                return saveExercisePractice(userId, current.gameId, played)
              }}
              className="px-4 py-2 max-sm:h-11 text-sm font-medium border border-zinc-700 text-zinc-200 rounded-lg hover:border-zinc-500 transition-colors"
            />
          )}
          counted={current.key in results}
          onPrevious={() => setIndex(value => Math.max(0, value - 1))}
          onNext={() => setIndex(value => value + 1)}
        />
      ) : cards.length === 0 ? (
        <div className="py-16 text-center text-zinc-500 flex flex-col items-center gap-2">
          <p>
            {applied.source === 'exercises'
              ? 'No exercises match these rows.'
              : 'No positions match these rows.'}
          </p>
          <p className="text-xs text-zinc-600">
            {applied.source === 'exercises' ? (
              <>
                Work one out on a{' '}
                <Link href="/guides" className="underline">
                  sheet
                </Link>{' '}
                and tick it Solved, or widen the rows above.
              </>
            ) : (
              <>
                Review or analyse games from the{' '}
                <Link href={`/dashboard${writeFilters(filters)}`} className="underline">
                  dashboard
                </Link>
                , or widen the rows above.
              </>
            )}
          </p>
        </div>
      ) : (
        <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col gap-3 items-start">
          <h2 className="font-semibold text-sm">That is the lot</h2>
          <p className="text-sm text-zinc-400">
            {answered.length > 0
              ? `You found a good move in ${sessionCorrect} of ${answered.length}.`
              : 'Nothing attempted this time.'}
          </p>
          <Button
            onClick={restart}
            size="md"
          >
            Go round again
          </Button>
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
              <span>Tag</span>
              <span className="text-right">Found</span>
              <span className="text-right">Tries</span>
              <span className="text-right">New</span>
            </div>
            {progress.byTag.map(score => (
              <div
                key={score.tag}
                className="grid grid-cols-[1fr_4rem_4rem_4rem] gap-2 px-2 py-2 text-sm border-b border-zinc-800/60"
              >
                <span className="text-zinc-100 min-w-0 truncate">{tagName(score.tag, vocabulary)}</span>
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
      </div>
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
