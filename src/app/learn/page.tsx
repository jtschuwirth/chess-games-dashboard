'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import Chip from '@/components/Chip'
import DrillCardView from '@/components/DrillCard'
import FilterPanel, { FilterRow } from '@/components/FilterPanel'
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
import { getGames, getGuides, getOpenings, getPatterns, getTagGroups } from '@/lib/firestore'
import { activeMarks, countBy, markTint } from '@/lib/mistakes'
import { gamePhases } from '@/lib/clocks'
import { buildOpeningTree, findPath, flattenTree } from '@/lib/opening'
import { patternTags } from '@/lib/pattern'
import { arrivalCounts, positionKeyMap, scopeGames } from '@/lib/scope'
import { ARCS, ARC_LABEL } from '@/lib/shape'
import { STANDING_INK, STANDING_LABEL, STANDINGS } from '@/lib/verdict'
import {
  DRILL_PRESETS,
  readDrillFilter,
  phaseOfCard,
  sameDrillFilter,
  writeDrillFilter,
  activeDrillRows,
  buildDrillCards,
  buildExerciseCards,
  drillProgress,
  exceptDrill,
  fromGuides,
  isDrillSource,
  matchesDrill,
  matchesPreset,
  sheetsToDrill,
  shuffleByWeight,
  standingOfCard,
  toggleDrillRow,
  NO_DRILL_FILTER,
  type DrillFilter,
  type DrillPreset,
  type DrillSource,
} from '@/lib/drill'
import type { TagGroup } from '@/lib/tags'
import type {
  DrillStat,
  ExerciseGuide,
  GameRecord,
  GameReview,
  OpeningLine,
  PatternRecord,
} from '@/types/chess'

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
  const [patterns, setPatterns] = useState<PatternRecord[]>([])
  const [vocabulary, setVocabulary] = useState<TagGroup[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)

  const [source, setSource] = useState<DrillSource>(() => {
    const raw = searchParams.get('from')
    return raw && isDrillSource(raw) ? raw : 'reviewed'
  })
  const [filters, setFilters] = useState<Filters>(() => readFilters(searchParams))
  /**
   * The three this page adds, which narrow the **cards** rather than the games.
   *
   * They sit in the query string beside the dashboard's, so a reload keeps them.
   */
  const [cardFilter, setCardFilter] = useState<DrillFilter>(() =>
    readDrillFilter(new URLSearchParams(searchParams.toString())),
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
    cards: DrillFilter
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
    if (source !== 'reviewed') query.set('from', source)
    Object.entries(writeDrillFilter(cardFilter)).forEach(([key, value]) => query.set(key, value))
    const text = query.toString()
    return text ? `?${text}` : ''
  }, [filters, source, cardFilter])

  const patch = useCallback((changes: Partial<Filters>) => {
    setFilters(prev => ({ ...prev, ...changes }))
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
  const dealtSheets = useMemo(
    () => (applied ? sheetsToDrill(guides, applied.source) : []),
    [guides, applied],
  )
  const dealt = useMemo(
    () =>
      !applied
        ? []
        : fromGuides(applied.source)
          ? buildExerciseCards(dealtSheets)
          : buildDrillCards(dealtScoped, applied.source),
    [dealtScoped, applied, dealtSheets],
  )
  const queue = useMemo(
    () => (applied ? shuffleByWeight(dealt.filter(card => matchesDrill(card, applied.cards)), seed) : []),
    [dealt, applied, seed],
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
  const byPhase = useMemo(
    () => countBy(countsFor('phases'), card => phaseOfCard(card) ?? ''),
    [countsFor],
  )
  const byMark = useMemo(
    () => countBy(countsFor('marks'), card => card.playedTag ?? ''),
    [countsFor],
  )
  const marks = useMemo(() => activeMarks(), [])
  const activeRows = activeDrillRows(cardFilter)
  const patternTagList = useMemo(() => patternTags(patterns), [patterns])
  const gameById = useMemo(
    () => new Map((games ?? []).map(game => [game.id, game] as const)),
    [games],
  )

  /**
   * Everything a preset sets, in one press — see `DRILL_PRESETS`.
   *
   * It sets the **draft** like any other row, rather than dealing on the spot: a preset
   * is three controls moved at once, and a press that re-dealt would make it the one
   * control on the panel that behaves differently from the ones it is setting.
   */
  const apply = useCallback((preset: DrillPreset) => {
    setSource(preset.source)
    setFilters(preset.filters)
    setCardFilter(preset.cards)
  }, [])

  /** Commit the panel: the queue, the address bar and the card you are on, together. */
  const applyFilters = useCallback(() => {
    setApplied({ source, filters, cards: cardFilter })
    setIndex(0)
  }, [source, filters, cardFilter])

  const toggle = useCallback(
    <K extends keyof DrillFilter>(row: K, value: DrillFilter[K][number]) => {
      setCardFilter(current => toggleDrillRow(current, row, value))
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
      {applied && fromGuides(applied.source)
        ? `${dealtSheets.length} sheet${dealtSheets.length === 1 ? '' : 's'}`
        : `${dealtScoped.length} game${dealtScoped.length === 1 ? '' : 's'}`}
    </>
  )

  /** What Apply would deal, which is what the button says and what the rows narrow to. */
  const pending = useMemo(
    () => available.filter(card => matchesDrill(card, cardFilter)).length,
    [available, cardFilter],
  )
  const narrowed = available.length - pending
  /** Whether the panel has been moved off what is being drilled. */
  const dirty =
    !applied ||
    source !== applied.source ||
    writeFilters(filters) !== writeFilters(applied.filters) ||
    !sameDrillFilter(cardFilter, applied.cards)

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
        One panel, and everything that narrows the drill is a row of it.

        The source chips, the engine switch and the readout used to sit in a box of
        their own directly under this one — two controls that both mean "what am I
        drilling", a scroll apart, with the question split across them: which positions
        (up here) and which set of positions (down there). They are rows now, so the
        whole of what the deal is made from is read in one table.

        It reads and writes the same query string the two dashboards do, so arriving
        from one keeps the slice and going back keeps it too. The rows narrowing a slice
        of games are dropped on a source that comes off a coach's sheet, which has no
        site, no clock and no date — see `scope`.
      */}
      <FilterPanel
        filters={filters}
        setFilters={setFilters}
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
        scope={!fromGuides(source)}
        count={readout}
        extraActive={fromGuides(source) ? 0 : activeRows}
        onReset={() => {
          setFilters(DEFAULT_FILTERS)
          setCardFilter(NO_DRILL_FILTER)
        }}
        extraTitle="Positions"
        /*
          The slices worth keeping, as a strip over the rows: a preset *is* these rows set
          in one press. It sets the draft like any other chip; Apply deals it.
        */
        extraAbove={
          <>
            <span
              className="inline-flex items-center gap-1.5 mr-1 text-xs font-medium text-zinc-500"
              title="A whole set of rows in one press — the source, the games and the cards together"
            >
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 3h12v18l-6-4-6 4z" />
              </svg>
              Saved slices
            </span>
            {DRILL_PRESETS.map(preset => (
              <Chip
                key={preset.id}
                active={matchesPreset(preset, source, filters, cardFilter)}
                onClick={() => apply(preset)}
                title={preset.hint}
              >
                {preset.label}
              </Chip>
            ))}
          </>
        }
        extra={
          <>
            <FilterRow
              label="Drill"
              title="Which set of positions the deal is made from"
            >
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
            </FilterRow>

            {/*
              The three that read a game: where you stood when the move was played, what
              became of the game, and the mark. That pair is the one this page was
              missing — "the ones I was winning and threw" is the most useful sheet the
              drill can deal, and until now the only way to ask for it was to read the
              mistakes page and open the games by hand.
            */}
            {!fromGuides(source) && (
              <>
                {/*
                  A chip with nothing behind it is unpressable, **unless it is the one
                  that is on**. A preset sets a row outright, so it can light a value the
                  slice has none of — and a chip both active and dead is a filter with no
                  way off it. The Arrival row upstairs has always said this; now the rest
                  of them need to.
                */}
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
                        disabled={count === 0 && !cardFilter.stood.includes(standing)}
                        title={`${count} position${count === 1 ? '' : 's'} played from ${STANDING_LABEL[standing]}`}
                      >
                        <span
                          className={
                            cardFilter.stood.includes(standing) ? '' : STANDING_INK[standing]
                          }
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
                        disabled={count === 0 && !cardFilter.arcs.includes(arc)}
                        title={`${count} position${count === 1 ? '' : 's'} from a game you ${ARC_LABEL[arc]}`}
                      >
                        {ARC_LABEL[arc]}
                      </Chip>
                    )
                  })}
                </FilterRow>

                <FilterRow
                  label="Played in"
                  title="The phase of the game the move was played in, in your own move numbers"
                >
                  {gamePhases().map(phase => {
                    const count = byPhase.get(phase.label) ?? 0
                    const on = cardFilter.phases.includes(phase.label)
                    return (
                      <Chip
                        key={phase.label}
                        active={on}
                        onClick={() => toggle('phases', phase.label)}
                        disabled={count === 0 && !on}
                        title={`${phase.name} — ${count} position${count === 1 ? '' : 's'}`}
                      >
                        {phase.name}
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
                        disabled={count === 0 && !cardFilter.marks.includes(mark)}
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
            )}

            <FilterRow label="From" title="Where these positions come from">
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
            </FilterRow>

          </>
        }
        footer={
          <div className="flex flex-col gap-2">
            {/*
              **Apply, because a deal is not a list.** Every other panel in this app
              narrows as you press, which is right when what is being narrowed is a list
              you are looking at. Here the press would re-deal, and the card you are in
              the middle of would be replaced by whichever one the new shuffle put first.
              So the rows are a draft and this commits them — the queue, the address bar
              and the position you are on, together.
            */}
            <div className="flex items-center gap-3">
              <button
                onClick={applyFilters}
                disabled={!dirty}
                className="h-10 px-5 text-sm font-semibold bg-emerald-400 text-emerald-950 rounded-[10px] hover:bg-emerald-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {dirty ? `Apply · ${pending} position${pending === 1 ? '' : 's'}` : 'Applied'}
              </button>
              {dirty && applied && (
                <button
                  onClick={() => {
                    setSource(applied.source)
                    setFilters(applied.filters)
                    setCardFilter(applied.cards)
                  }}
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

      {!applied ? null : current ? (
        <DrillCardView
          key={current.key}
          userId={userId}
          card={current}
          position={index + 1}
          total={cards.length}
          review={
            current.gameId in reviews
              ? reviews[current.gameId]
              : (gameById.get(current.gameId)?.review ?? null)
          }
          tagGroups={vocabulary}
          patternTags={patternTagList}
          onAnswered={(stat, correct) => {
            void correct
            setResults(prev => ({ ...prev, [current.key]: stat }))
          }}
          onReviewed={next => setReviews(prev => ({ ...prev, [current.gameId]: next }))}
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
