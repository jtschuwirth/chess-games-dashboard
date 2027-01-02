'use client'

import { Suspense, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import AddToDrills from '@/components/AddToDrills'
import DrillCardView from '@/components/DrillCard'
import Drills from '@/components/Drills'
import FilterBar from '@/components/FilterBar'
import FilterRow from '@/components/FilterRow'
import Modal from '@/components/Modal'
import MoveFilterRows, { moveFilterPills } from '@/components/MoveFilterRows'
import OpeningTraining from '@/components/OpeningTraining'
import PageShell, { LoadError, Spinner, errorText } from '@/components/PageShell'
import PatternInternalise from '@/components/PatternInternalise'
import PlayFromHere from '@/components/PlayFromHere'
import PracticeHead, { type HeadProps, type TrainingProps } from '@/components/PracticeHead'
import PracticeStats from '@/components/PracticeStats'
import Panel from '@/components/Section'
import TagFilterRows from '@/components/TagFilterRows'
import { LINK } from '@/components/ui'
import { Meter } from '@/components/ui/Figures'
import PageHeader from '@/components/ui/PageHeader'
import RemovableTag from '@/components/ui/RemovableTag'
import Segmented from '@/components/ui/Segmented'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import { queueBusy } from '@/lib/analysis-queue'
import { readFilters, type Filters } from '@/lib/dashboard-filters'
import {
  DEFAULT_EXERCISE_FILTER,
  RECORD_HINT,
  RECORD_LABEL,
  RECORD_STATES,
  buildDrillCards,
  buildExerciseCards,
  dealCard,
  drillProgress,
  inRecordState,
  matchesDrill,
  matchesRecord,
  readExerciseFilter,
  readRecordFilter,
  shuffleByWeight,
  writeExerciseFilter,
  type DrillSource,
  type ExerciseFilter,
  type RecordState,
} from '@/lib/drill'
import { terminateEngine } from '@/lib/engine'
import { getGuides, getPatterns, getTagGroups, saveExercisePractice, savePracticeGame } from '@/lib/firestore'
import {
  NO_MISTAKE_FILTER,
  activeMoveRows,
  readMoveFilter,
  writeMoveFilter,
  type MistakeFilter,
  type MoveFacts,
  type Tri,
} from '@/lib/mistakes'
import { backTarget, readFrom, withFrom } from '@/lib/nav'
import { patternTags } from '@/lib/pattern'
import { withTry } from '@/lib/practice'
import { scopeGames } from '@/lib/scope'
import { tagName, type TagGroup } from '@/lib/tags'
import { trainingOf, type Training } from '@/lib/training'
import { useSlice } from '@/lib/use-slice'
import type { DrillStat, ExerciseGuide, GameRecord, GameReview, PatternRecord } from '@/types/chess'

/** The cards with what has been answered since the games were read laid over them. */
function withRecord<T extends { key: string; stat: DrillStat | null }>(
  cards: T[],
  record: Record<string, DrillStat>,
): T[] {
  return cards.map(card => (record[card.key] ? { ...card, stat: record[card.key] } : card))
}

function pct(part: number, whole: number): string {
  return whole === 0 ? '' : `${Math.round((part / whole) * 100)}%`
}

/** What is being practised, as against what the set-up screen says now. */
interface Deal {
  source: DrillSource
  filters: Filters
  cards: MistakeFilter
  exercises: ExerciseFilter
  record: RecordState[]
  /** Your record as it stood at the deal, so answering a card never drops it from the queue. */
  stats: Record<string, DrillStat>
  /**
   * The games as they stood at the deal: a sync or an analysis landing half way through
   * would add cards and shift the one you are looking at. Null until they are read.
   */
  games: GameRecord[] | null
}

const newSeed = () => Math.floor(Math.random() * 0x7fffffff)

/**
 * Positions out of your games, or off your coach's sheets, in two screens. The first says
 * which; nothing is dealt until you press Start practising. The second is one position at a
 * time, with the answer withheld.
 */
function Positions({ userId, address, head, source }: TrainingProps & { source: DrillSource }) {
  /** The rows that narrow the positions rather than the games. */
  const [cardFilter, setCardFilter] = useState<MistakeFilter>(() => readMoveFilter(address))
  const [exerciseFilter, setExerciseFilter] = useState<ExerciseFilter>(() => readExerciseFilter(address))
  const [recordFilter, setRecordFilter] = useState<RecordState[]>(() => readRecordFilter(address))

  /** The set-up is in the address beside the games filters, so a reload restores it. */
  const extra = useMemo(
    () => ({
      ...(source !== 'games' ? { drill: source } : {}),
      ...(source === 'games' ? writeMoveFilter(cardFilter) : writeExerciseFilter(exerciseFilter)),
      ...(recordFilter.length > 0 ? { record: recordFilter.join(',') } : {}),
    }),
    [source, cardFilter, exerciseFilter, recordFilter],
  )
  const slice = useSlice(userId, extra, address)
  const { games, setGames, scoped, tree, positionKeys, filters, bar, search, crumb } = slice

  const [guides, setGuides] = useState<ExerciseGuide[] | null>(null)
  const [patterns, setPatterns] = useState<PatternRecord[]>([])
  const [vocabulary, setVocabulary] = useState<TagGroup[]>([])
  const [sideError, setSideError] = useState<string | null>(null)
  const [asked, setAsked] = useState(0)
  useEffect(() => {
    let gone = false
    Promise.all([getGuides(userId), getPatterns(userId), getTagGroups(userId)])
      .then(([loadedGuides, loadedPatterns, loadedTags]) => {
        if (gone) return
        setGuides(loadedGuides)
        setPatterns(loadedPatterns)
        setVocabulary(loadedTags)
        setSideError(null)
      })
      .catch(caught => !gone && setSideError(errorText(caught, 'Could not load your exercises.')))
    return () => {
      gone = true
    }
  }, [userId, asked])

  /*
    `start=1` is a button on another page that says it starts practising, so it deals
    without stopping here. A plain visit deals nothing: dealing is the slow part, and
    everything is the deal nobody asks for.
  */
  const [deal, setDeal] = useState<Deal | null>(() =>
    address.get('start') === '1'
      ? { source, filters, cards: cardFilter, exercises: exerciseFilter, record: recordFilter, stats: {}, games: null }
      : null,
  )
  const [solving, setSolving] = useState(deal !== null)
  if (deal && !deal.games && games) setDeal({ ...deal, games })

  const [index, setIndex] = useState(0)
  /**
   * Reviews written here, laid over the games rather than into them: a write-up is what
   * puts a position in the deal, so writing one back would shift every later card.
   */
  const [reviews, setReviews] = useState<Record<string, GameReview | null>>({})
  /** This round's score, which starts over with it. */
  const [results, setResults] = useState<Record<string, DrillStat>>({})
  /** Every answer since the games were read, or a second round would count from a stale record. */
  const [stats, setStats] = useState<Record<string, DrillStat>>({})
  /** The order is a function of this, so a render never moves the next card. */
  const [seed, setSeed] = useState(newSeed)

  // the queue may be mid-game, and letting go of the engine would fail that game
  useEffect(() => {
    return () => {
      if (!queueBusy()) terminateEngine()
    }
  }, [])

  /* ---------------------------------------------------------------- the set-up */

  const ofGames = useMemo(() => buildDrillCards(scoped), [scoped])
  const ofExercises = useMemo(() => buildExerciseCards(guides ?? [], exerciseFilter), [guides, exerciseFilter])
  const available = useMemo(
    () => withRecord(source === 'exercises' ? ofExercises : ofGames, stats),
    [source, ofExercises, ofGames, stats],
  )
  // each side counted with the other in force, so a chip knows what pressing it would give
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
  const pending = useMemo(
    () => inRows.filter(card => matchesRecord(card.stat, recordFilter)).length,
    [inRows, recordFilter],
  )
  /** The tags the exercises carry under the other two rows, for the tag chips to count. */
  const exerciseTags = useMemo(
    () => buildExerciseCards(guides ?? [], { ...exerciseFilter, tags: [] }).map(card => card.tags),
    [guides, exerciseFilter],
  )
  const [allRows, setAllRows] = useState(false)

  /* ------------------------------------------------------------------ the deal */

  const dealt = useMemo(
    () =>
      !deal
        ? []
        : deal.source === 'exercises'
          ? buildExerciseCards(guides ?? [], deal.exercises)
          : buildDrillCards(scopeGames(deal.games ?? [], tree, positionKeys, deal.filters)),
    [deal, guides, tree, positionKeys],
  )
  const queue = useMemo(
    () =>
      deal
        ? shuffleByWeight(
            withRecord(dealt, deal.stats).filter(
              card =>
                matchesRecord(card.stat, deal.record) &&
                (deal.source === 'exercises' || matchesDrill(card, deal.cards)),
            ),
            seed,
          )
        : [],
    [dealt, deal, seed],
  )
  const cards = useMemo(() => withRecord(queue, stats), [queue, stats])
  const patternTagList = useMemo(() => patternTags(patterns), [patterns])
  const gameById = useMemo(() => new Map((games ?? []).map(game => [game.id, game] as const)), [games])
  const next = cards[index] ?? null
  // only the card on screen needs its position, so only its game is replayed
  const current = useMemo(() => next && dealCard(next, gameById.get(next.gameId)), [next, gameById])
  /** The game the card came out of, or the sheet a coach's exercise did. */
  const currentGame = next ? gameById.get(next.gameId) : undefined
  const currentGuide = guides?.find(guide => guide.id === next?.gameId)
  const currentLine = useMemo(() => currentGame?.moves.slice(0, next?.ply) ?? [], [currentGame, next])
  const progress = useMemo(() => drillProgress(cards), [cards])
  const answered = Object.values(results)
  const right = answered.filter(stat => stat.lastCorrect).length

  // a new card starts at its board, not wherever the last answer had been scrolled to
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (solving) top.current?.scrollIntoView({ block: 'start' })
  }, [solving, index])

  // a transition, so the button says it is working before the deal holds the page up
  const [dealing, startDealing] = useTransition()
  const start = () =>
    startDealing(() => {
      setDeal({
        source,
        filters,
        cards: cardFilter,
        exercises: exerciseFilter,
        record: recordFilter,
        stats,
        games,
      })
      setIndex(0)
      setResults({})
      setSeed(newSeed())
      setSolving(true)
    })

  function restart() {
    setIndex(0)
    setResults({})
    // dealt against what you know now, so "wrong last time" is only what is still wrong
    setDeal(now => now && { ...now, stats })
    setSeed(newSeed())
  }

  const error = slice.error ?? sideError
  const loading = games === null || guides === null

  if (error || loading) {
    return (
      <>
        {head()}
        {error ? (
          <LoadError
            message={error}
            onRetry={() => {
              if (slice.error) slice.reload()
              if (sideError) setAsked(count => count + 1)
            }}
          />
        ) : (
          <Skeleton rows={6} />
        )}
      </>
    )
  }

  /* --------------------------------------------------------------- one position */

  if (solving && deal) {
    const over = index >= cards.length
    const sticking = progress.byTag.length > 0 && (
      <Panel flush title="What is sticking">
        <table className="tbl">
          <thead>
            <tr>
              <th>Tag</th>
              <th className="r w-[18%]">Right</th>
              <th className="r w-[18%]">Tries</th>
              <th className="r w-[18%]">New</th>
            </tr>
          </thead>
          <tbody>
            {progress.byTag.map(score => (
              <tr key={score.tag}>
                <th scope="row">{tagName(score.tag, vocabulary)}</th>
                <td
                  className={`r ${
                    score.attempts === 0 ? '' : score.correct / score.attempts < 0.5 ? 'text-loss' : 'text-win'
                  }`}
                >
                  {pct(score.correct, score.attempts)}
                </td>
                <td className="r">{score.attempts}</td>
                <td className="r">{score.untried}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    )
    return (
      <>
        <PageHeader
          title="Practice"
          crumb={crumb}
          actions={
            <Button kind="default" onClick={() => setSolving(false)}>
              Choose positions
            </Button>
          }
        />

        {!over && (
          <div ref={top} className="scroll-mt-4 flex items-center gap-2 text-sm">
            <Button
              kind="quiet"
              size="sm"
              icon="back"
              aria-label="Previous position"
              title="Previous position"
              disabled={index === 0}
              onClick={() => setIndex(value => Math.max(0, value - 1))}
            />
            <span className="whitespace-nowrap">
              <span className="font-semibold text-ink">{index + 1}</span> of {cards.length}
            </span>
            <Button
              kind="quiet"
              size="sm"
              icon="forward"
              aria-label="Next position"
              title="Next position"
              disabled={index === cards.length - 1}
              onClick={() => setIndex(value => value + 1)}
            />
            <span className="flex-1 mx-1">
              <Meter share={(index + 1) / cards.length} tone="you" />
            </span>
            {answered.length > 0 && (
              <span className="whitespace-nowrap max-nav:hidden">
                {right} of {answered.length} right so far
              </span>
            )}
            <Button kind="quiet" onClick={() => setIndex(cards.length)}>
              End
            </Button>
          </div>
        )}

        {next && !current ? (
          <Notice
            tone="warn"
            action={
              <Button kind="default" size="sm" onClick={() => setIndex(value => value + 1)}>
                Next position
              </Button>
            }
          >
            The moves of that game could not be read.
          </Notice>
        ) : current ? (
          <DrillCardView
            key={current.key}
            userId={userId}
            card={current}
            aside={sticking}
            review={current.gameId in reviews ? reviews[current.gameId] : (currentGame?.review ?? null)}
            tagGroups={vocabulary}
            patternTags={patternTagList}
            onAnswered={stat => {
              setResults(prev => ({ ...prev, [current.key]: stat }))
              setStats(prev => ({ ...prev, [current.key]: stat }))
            }}
            onReviewed={review => setReviews(prev => ({ ...prev, [current.gameId]: review }))}
            analysis={currentGame?.analysis}
            playFromHere={answerShown => (
              <>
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
                    setGuides(list => withTry(list ?? [], current.gameId, played))
                    return saveExercisePractice(userId, current.gameId, played)
                  }}
                />
                <AddToDrills
                  userId={userId}
                  startFen={currentGame ? undefined : current.fen}
                  line={currentLine}
                  color={current.color}
                  name={current.origin ? `${current.origin.guideName}: ${current.origin.title}` : `Against ${current.opponent}, move ${current.moveNumber}`}
                  origin={
                    current.origin
                      ? { kind: 'exercise', id: current.gameId, at: current.origin.exerciseId }
                      : { kind: 'game', id: current.gameId, at: current.ply }
                  }
                  tagNames={current.tags.map(id => tagName(id, vocabulary))}
                />
              </>
            )}
            counted={current.key in results}
            onNext={() => setIndex(value => value + 1)}
          />
        ) : cards.length === 0 ? (
          <Panel>
            <EmptyState title="No positions match" action={<Button onClick={() => setSolving(false)}>Choose positions</Button>}>
              Widen what you picked, or write up and analyse a few more games.
            </EmptyState>
          </Panel>
        ) : (
          <>
            <Panel>
              <EmptyState
                title="That is all of them"
                action={
                  <>
                    <Button onClick={restart}>Go round again</Button>
                    <Button kind="default" onClick={() => setSolving(false)}>
                      Choose positions
                    </Button>
                  </>
                }
              >
                {answered.length > 0
                  ? `You got ${right} of ${answered.length} right.`
                  : 'You did not answer any this time.'}
              </EmptyState>
            </Panel>
            {sticking}
          </>
        )}
      </>
    )
  }

  /* ---------------------------------------------------------------- the set-up */

  const narrowed =
    recordFilter.length > 0 ||
    (source === 'games'
      ? activeMoveRows(cardFilter) > 0
      : JSON.stringify(exerciseFilter) !== JSON.stringify(DEFAULT_EXERCISE_FILTER))
  const reset = () => {
    setRecordFilter([])
    if (source === 'games') setCardFilter(NO_MISTAKE_FILTER)
    else setExerciseFilter(DEFAULT_EXERCISE_FILTER)
  }

  /** A sheet row: whether the sheet is starred, whether the exercise is ticked. */
  const exerciseRow = (row: 'sheet' | 'solved', label: string, yes: string, no: string) => (
    <FilterRow label={label} inline>
      <Segmented
        label={label}
        options={(['any', 'yes', 'no'] as Tri[]).map(value => ({
          value,
          label: value === 'any' ? 'Any' : value === 'yes' ? yes : no,
        }))}
        value={exerciseFilter[row]}
        onChange={value => setExerciseFilter(now => ({ ...now, [row]: value }))}
      />
    </FilterRow>
  )

  // the rows the short form does not draw, so nothing narrowing the deal is out of sight
  const hidden = moveFilterPills(cardFilter, setCardFilter).filter(
    pill => !/^(marks|stood|phases|tags):|^(reviewed|starred)$/.test(pill.key),
  )

  return (
    <>
      {head({
        // the games' filters stay in the address, and say nothing about a sheet
        query: source === 'games' ? slice.query : new URLSearchParams(extra).toString(),
        apply: params => {
          setRecordFilter(readRecordFilter(params))
          if (source === 'exercises') return setExerciseFilter(readExerciseFilter(params))
          setCardFilter(readMoveFilter(params))
          bar.setFilters(readFilters(params))
        },
      })}
      <div className="grid gap-6 nav:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_380px] items-start">
          <Panel
            flush
            title="Narrow them down"
            actions={
              narrowed && (
                <Button kind="quiet" onClick={reset}>
                  Reset
                </Button>
              )
            }
          >
            <div className="p-4 nav:p-5 flex flex-col gap-5">
              <FilterRow label="Your record" title="How you did on these positions before">
                {RECORD_STATES.map(state => {
                  const on = recordFilter.includes(state)
                  const count = inRows.filter(card => inRecordState(card.stat, state)).length
                  return (
                    <Chip
                      key={state}
                      active={on}
                      disabled={count === 0 && !on}
                      title={`${RECORD_HINT[state]}: ${count} position${count === 1 ? '' : 's'}`}
                      onClick={() =>
                        setRecordFilter(now =>
                          RECORD_STATES.filter(other => (other === state) !== now.includes(other)),
                        )
                      }
                    >
                      {RECORD_LABEL[state]}
                    </Chip>
                  )
                })}
              </FilterRow>
              {source === 'games' ? (
                <>
                  <MoveFilterRows
                    facts={facts}
                    filter={cardFilter}
                    onChange={setCardFilter}
                    noun="position"
                    onMore={() => setAllRows(true)}
                  />
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button kind="default" icon="sliders" onClick={() => setAllRows(true)}>
                      All move filters
                    </Button>
                    {hidden.map(pill => (
                      <RemovableTag key={pill.key} onRemove={pill.onRemove}>
                        {pill.label}
                      </RemovableTag>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
                    {exerciseRow('sheet', 'Sheet', 'Starred', 'Not starred')}
                    {exerciseRow('solved', 'Exercise', 'Solved', 'Not solved')}
                  </div>
                  <TagFilterRows
                    tagged={exerciseTags}
                    picked={exerciseFilter.tags}
                    onChange={tags => setExerciseFilter(now => ({ ...now, tags }))}
                    noun="exercise"
                  />
                </>
              )}
            </div>
            {source === 'games' && (
              <div className="border-t border-line p-4 nav:p-5 flex flex-col gap-2.5">
                <h3 className="text-sm font-semibold text-ink">From these games</h3>
                <FilterBar {...bar} />
              </div>
            )}
          </Panel>

        <div className="max-nav:sticky max-nav:bottom-0 max-nav:z-20 max-nav:-mx-4 nav:sticky nav:top-6">
          <section className="bg-surface border border-line max-nav:border-x-0 max-nav:border-b-0 nav:rounded-card px-4 py-3 nav:p-5 flex nav:flex-col max-nav:items-center gap-4">
            <div className="max-nav:shrink-0">
              <div className="text-lg nav:text-2xl font-semibold text-ink">{pending}</div>
              <div className="text-sm text-ink-3">position{pending === 1 ? ' matches' : 's match'}</div>
            </div>
            {pending > 0 ? (
              <p className="text-sm max-nav:hidden">Dealt in a new order each time.</p>
            ) : (
              <p className="text-sm max-nav:hidden">
                {source === 'exercises' ? (
                  <>
                    Solve one on a{' '}
                    <Link href="/guides" className={LINK}>
                      sheet
                    </Link>{' '}
                    and tick it Solved, or widen the filters.
                  </>
                ) : (
                  <>
                    Review or analyse some{' '}
                    <Link href={withFrom(`/games${search}`, '/learn')} className={LINK}>
                      games
                    </Link>
                    , or widen the filters.
                  </>
                )}
              </p>
            )}
            <Button size="lg" className="w-full" disabled={pending === 0 || dealing} onClick={start}>
              {dealing && <Spinner size="w-4 h-4" />}
              Start practising
            </Button>
            {deal && index < cards.length && (
              <Button kind="default" className="w-full" onClick={() => setSolving(true)}>
                Back to {index + 1} of {cards.length}
              </Button>
            )}
          </section>
        </div>
      </div>

      <Modal open={allRows} onClose={() => setAllRows(false)} title="Move filters" width="35rem">
        {allRows && (
          <>
            <div className="p-5 flex flex-col gap-5">
              <MoveFilterRows facts={facts} filter={cardFilter} onChange={setCardFilter} noun="position" />
            </div>
            <div className="sticky bottom-0 flex items-center gap-2 px-5 py-3.5 bg-surface border-t border-line">
              <Button onClick={() => setAllRows(false)}>
                Show {pending} position{pending === 1 ? '' : 's'}
              </Button>
              <Button kind="quiet" onClick={() => setCardFilter(NO_MISTAKE_FILTER)}>
                Reset
              </Button>
            </div>
          </>
        )}
      </Modal>
    </>
  )
}

/** Both kinds of position are one component, so going from one to the other keeps its filters. */
const bodyOf = (part: Training) => (part === 'exercises' ? 'games' : part)

/**
 * Practice: everything you can train, on one page. What there is to train is written up
 * elsewhere, in your reviews, your patterns and your sheets; here you pick from it.
 */
function LearnBody({ userId }: { userId: string }) {
  const searchParams = useSearchParams()
  /** The part being shown, and the address it was opened with. A new visit starts it afresh. */
  const [at, setAt] = useState(() => {
    const address = new URLSearchParams(searchParams.toString())
    return { part: trainingOf(address), address, visit: 0 }
  })
  /** Where each part was left, so coming back to it finds its filters. */
  const [left, setLeft] = useState<Partial<Record<Training, string>>>({})
  const [from] = useState(() => readFrom(searchParams.get('from')))
  const crumb = from ? backTarget(from, { href: '/', label: 'Home' }) : undefined

  function open(query: string) {
    setLeft(now => ({ ...now, [bodyOf(at.part)]: window.location.search }))
    const address = new URLSearchParams(query)
    address.delete('from')
    if (from) address.set('from', from)
    setAt(now => ({ part: trainingOf(address), address, visit: now.visit + 1 }))
  }

  function pick(part: Training) {
    if (bodyOf(part) === bodyOf(at.part)) return setAt(now => ({ ...now, part }))
    const address = new URLSearchParams(left[bodyOf(part)] ?? '')
    address.set('drill', part)
    open(address.toString())
  }

  const head = (filters?: HeadProps['filters']) => (
    <PracticeHead
      userId={userId}
      part={at.part}
      crumb={crumb}
      onPick={pick}
      filters={filters}
      onApply={query => {
        if (query === null) return filters?.apply(new URLSearchParams())
        const params = new URLSearchParams(query)
        if (trainingOf(params) === at.part) filters?.apply(params)
        else open(query)
      }}
    />
  )
  const body = { userId, address: at.address, crumb, head }

  if (at.part === 'openings') return <OpeningTraining key={at.visit} {...body} />
  if (at.part === 'play') return <Drills key={at.visit} {...body} />
  if (at.part === 'internalise') return <PatternInternalise key={at.visit} {...body} />
  if (at.part === 'stats') return <PracticeStats key={at.visit} {...body} onPractise={open} />
  return <Positions key={at.visit} {...body} source={at.part} />
}

export default function LearnPage() {
  return (
    <PageShell title="Practice" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={6} />}>
          <LearnBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
