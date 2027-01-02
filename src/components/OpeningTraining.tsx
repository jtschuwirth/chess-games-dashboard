'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import DrillSetup, { RecordRow } from '@/components/DrillSetup'
import FilterBar from '@/components/FilterBar'
import FilterRow from '@/components/FilterRow'
import FormDialog from '@/components/FormDialog'
import { Field } from '@/components/Label'
import OpeningDrillCard from '@/components/OpeningDrillCard'
import OpeningName from '@/components/OpeningName'
import { LoadError, errorText } from '@/components/PageShell'
import type { TrainingProps } from '@/components/PracticeHead'
import Panel from '@/components/Section'
import { INPUT } from '@/components/ui'
import { Meter } from '@/components/ui/Figures'
import Info from '@/components/ui/Info'
import PageHeader from '@/components/ui/PageHeader'
import RemovableTag from '@/components/ui/RemovableTag'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import { UNCLASSIFIED_OPENING, readFilters } from '@/lib/dashboard-filters'
import { chessDayKey } from '@/lib/days'
import { recordAttempt } from '@/lib/drill'
import { terminateEngine } from '@/lib/engine'
import { queueBusy } from '@/lib/analysis-queue'
import { getOpeningGoal, getOpeningPractice, saveOpeningAnswer, saveOpeningGoal } from '@/lib/firestore'
import { findPath, formatMoves, openingTagNodes, subtreeOpenings } from '@/lib/opening'
import {
  NO_OPENING_FILTER,
  alreadyShown,
  dealLines,
  endOf,
  filedUnder,
  matchesOpeningFilter,
  openingCards,
  readOpeningFilter,
  slipsOf,
  toReinforce,
  writeOpeningFilter,
  type OpeningCard,
  type OpeningDrillFilter,
  type OpeningPractice,
  type SlipState,
} from '@/lib/opening-drill'
import { scoresBy } from '@/lib/practice-stats'
import { bookFrom } from '@/lib/repertoire'
import { useBookReadings, useRepertoire } from '@/lib/use-repertoire'
import { useSlice } from '@/lib/use-slice'
import type { Color } from '@/types/chess'

const SLIPS: { value: SlipState; label: string; title: string }[] = [
  { value: 'open', label: 'To reinforce', title: 'Missed in a game, and not found here since that game' },
  { value: 'any', label: 'Missed in a game', title: 'You played something else in at least one game' },
]

const newSeed = () => Math.floor(Math.random() * 0x7fffffff)

/** How many opening moves you have answered today, against how many you mean to. */
function Goal({ userId, today, goal, onGoal }: { userId: string; today: number; goal: number | null; onGoal: (goal: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const wanted = Number(draft)
  const valid = draft?.trim() === '' || (Number.isInteger(wanted) && wanted > 0 && wanted <= 1000)

  return (
    <section className="bg-surface border border-line rounded-card px-4 nav:px-5 py-3.5 flex items-center gap-x-4 gap-y-2 flex-wrap">
      <span className="text-sm">
        <span className="font-semibold text-ink">{today}</span>
        {goal ? ` of ${goal} moves today` : ` move${today === 1 ? '' : 's'} answered today`}
      </span>
      {goal !== null && (
        <span className="flex-[1_1_8rem]">
          <Meter share={today / goal} tone={today >= goal ? 'win' : 'you'} />
        </span>
      )}
      {goal !== null && today >= goal && <span className="text-sm text-win">Done for today</span>}
      <Button kind="default" size="sm" className="ml-auto" onClick={() => setDraft(goal ? String(goal) : '')}>
        {goal ? 'Change the goal' : 'Set a daily goal'}
      </Button>
      <FormDialog
        open={draft !== null}
        onClose={() => setDraft(null)}
        title="Daily goal"
        submit="Save"
        busy={busy}
        disabled={!valid}
        error={error}
        width="24rem"
        onSubmit={async () => {
          setBusy(true)
          setError(null)
          try {
            const next = draft?.trim() ? wanted : null
            await saveOpeningGoal(userId, next)
            onGoal(next)
            setDraft(null)
          } catch (caught) {
            setError(errorText(caught, 'That could not be saved.'))
          }
          setBusy(false)
        }}
      >
        <Field label="Opening moves a day">
          <input
            data-autofocus
            inputMode="numeric"
            autoComplete="off"
            value={draft ?? ''}
            onChange={event => setDraft(event.target.value)}
            placeholder="20"
            className={INPUT}
          />
        </Field>
        <p className="text-sm text-ink-3">Empty for no goal. A day runs from 6 in the morning.</p>
      </FormDialog>
    </section>
  )
}

/**
 * The repertoire, asked move by move. Two screens, as the rest of Practice is: the first
 * picks which moves, and the second asks them.
 */
export default function OpeningTraining({ userId, address, head }: TrainingProps) {
  const [filter, setFilter] = useState<OpeningDrillFilter>(() => readOpeningFilter(address))
  const extra = useMemo(() => ({ drill: 'openings', ...writeOpeningFilter(filter) }), [filter])
  const slice = useSlice(userId, extra, address)
  const { games, scoped, openings, tree, positionKeys, filters, crumb } = slice
  const { opening, openingTags } = filters
  const color = filter.after?.color ?? filters.color

  const [failed, setFailed] = useState<unknown>(null)
  const repertoire = useRepertoire(userId, setFailed)
  const readings = useBookReadings(repertoire, scoped, positionKeys)
  const [practice, setPractice] = useState<OpeningPractice | null>(null)
  const [goal, setGoal] = useState<number | null>(null)
  const [unsaved, setUnsaved] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    Promise.all([getOpeningPractice(userId), getOpeningGoal(userId)]).then(
      ([found, wanted]) => {
        if (!live) return
        setPractice(found)
        setGoal(wanted)
      },
      caught => live && setFailed(caught),
    )
    return () => {
      live = false
    }
  }, [userId])
  // the queue may be mid-game, and letting go of the engine would fail that game
  useEffect(
    () => () => {
      if (!queueBusy()) terminateEngine()
    },
    [],
  )

  const cards = useMemo(
    () => (repertoire && practice ? openingCards(repertoire, openings, practice.drills, slipsOf(scoped, readings)) : []),
    [repertoire, practice, openings, scoped, readings],
  )
  /** The lines picked, with the record and the games not asked about yet. */
  const inLines = useMemo(() => {
    const under = filter.after && repertoire ? bookFrom(repertoire[filter.after.color], endOf(filter.after.line)) : null
    const ids = (nodes: typeof tree) => new Set(nodes.flatMap(subtreeOpenings).map(one => one.id))
    const picked = findPath(tree, opening).at(-1)
    const line = picked && ids([picked])
    const tagged = openingTags.length > 0 ? ids(openingTagNodes(tree, openingTags)) : null
    return cards.filter(
      card =>
        (color === 'both' || card.color === color) &&
        (!under || under[card.position]) &&
        (!line || card.openings.some(id => line.has(id))) &&
        (opening !== UNCLASSIFIED_OPENING || card.openings.length === 0) &&
        (!tagged || card.openings.some(id => tagged.has(id))),
    )
  }, [cards, color, filter.after, repertoire, tree, opening, openingTags])
  const matching = useMemo(() => inLines.filter(card => matchesOpeningFilter(card, filter)), [inLines, filter])

  /* ------------------------------------------------------------------- the round */

  /** The moves being asked, taken once: the next must not change while you look at this one. */
  const [queue, setQueue] = useState<OpeningCard[] | null>(null)
  const [index, setIndex] = useState(0)
  /** This round's answers, by card. */
  const [results, setResults] = useState<Record<string, boolean>>({})
  /** The last question answered, so the next one down the same line carries on from it. */
  const [last, setLast] = useState<{ color: Color; line: string[]; played: string | null } | null>(null)
  const [seed] = useState(newSeed)
  const [now] = useState(() => Date.now())
  const next = useCallback(() => setIndex(value => value + 1), [])

  function deal(from: OpeningCard[], order = newSeed()) {
    setQueue(dealLines(from, order))
    setLast(null)
    setIndex(0)
    setResults({})
  }

  const loading = !games || !repertoire || !practice
  // a button on another page that says it starts practising deals without stopping here
  const [starting, setStarting] = useState(address.get('start') === '1')
  if (starting && !loading) {
    setStarting(false)
    if (matching.length > 0) deal(matching, seed)
  }

  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (queue) top.current?.scrollIntoView({ block: 'start' })
  }, [queue, index])

  if (slice.error || failed) {
    return (
      <>
        {head()}
        <LoadError
          message={slice.error ?? errorText(failed, 'Could not load your repertoire.')}
          onRetry={() => window.location.reload()}
        />
      </>
    )
  }
  if (loading) {
    return (
      <>
        {head()}
        <Skeleton rows={6} />
      </>
    )
  }

  const today = practice.days[chessDayKey(now)] ?? 0

  async function answered({ key, color, position, line }: OpeningCard, correct: boolean, played: string | null) {
    const at = Date.now()
    const day = chessDayKey(at)
    const stat = recordAttempt(practice!.drills[color][position] ?? null, correct, at)
    setResults(current => ({ ...current, [key]: correct }))
    setLast({ color, line, played: correct ? played : null })
    setPractice(
      current =>
        current && {
          drills: { ...current.drills, [color]: { ...current.drills[color], [position]: stat } },
          days: { ...current.days, [day]: (current.days[day] ?? 0) + 1 },
        },
    )
    try {
      await saveOpeningAnswer(userId, color, position, stat, day)
      setUnsaved(null)
    } catch (caught) {
      setUnsaved(errorText(caught, 'The last answer could not be saved.'))
    }
  }

  if (queue) {
    const card = queue[index]
    const said = Object.values(results)
    const right = said.filter(Boolean).length
    const live = new Map(cards.map(one => [one.key, one] as const))
    const round = queue.map(one => live.get(one.key) ?? one)
    const missed = round.filter(one => results[one.key] === false)
    const byOpening = scoresBy(round, filedUnder)

    return (
      <>
        <PageHeader
          title="Practice openings"
          crumb={crumb}
          actions={
            <Button kind="default" onClick={() => setQueue(null)}>
              Choose moves
            </Button>
          }
        />
        {unsaved && <Notice tone="bad">{unsaved}</Notice>}
        {card ? (
          <>
            <div ref={top} className="scroll-mt-4 flex items-center gap-2 text-sm">
              <Button
                kind="quiet"
                size="sm"
                icon="back"
                aria-label="Previous move"
                title="Previous move"
                disabled={index === 0}
                onClick={() => setIndex(value => value - 1)}
              />
              <span className="whitespace-nowrap">
                <span className="font-semibold text-ink">{index + 1}</span> of {queue.length}
              </span>
              <Button
                kind="quiet"
                size="sm"
                icon="forward"
                aria-label="Next move"
                title="Next move, without answering this one"
                disabled={index === queue.length - 1}
                onClick={next}
              />
              <span className="flex-1 mx-1">
                <Meter share={(index + 1) / queue.length} tone="you" />
              </span>
              {said.length > 0 && (
                <span className="whitespace-nowrap max-nav:hidden">
                  {right} of {said.length} right so far
                </span>
              )}
              {goal !== null && (
                <span className={`whitespace-nowrap ${today >= goal ? 'text-win' : ''}`}>
                  {today} of {goal} today
                </span>
              )}
              <Button kind="quiet" onClick={() => setIndex(queue.length)}>
                End
              </Button>
            </div>
            <OpeningDrillCard
              key={card.key}
              card={card}
              book={repertoire[card.color]}
              openings={card.openings.flatMap(id => openings.find(one => one.id === id) ?? [])}
              counted={card.key in results}
              startAt={last?.color === card.color ? alreadyShown(card.line, last) : 0}
              from={`/learn?${slice.query}`}
              onAnswered={(correct, played) => answered(card, correct, played)}
              onNext={next}
            />
          </>
        ) : (
          <>
            <Goal userId={userId} today={today} goal={goal} onGoal={setGoal} />
            <Panel>
              <EmptyState
                title={said.length === queue.length ? 'That is all of them' : 'That is it for now'}
                action={
                  <>
                    {missed.length > 0 && (
                      <Button onClick={() => deal(missed)}>
                        Ask the {missed.length} I missed
                      </Button>
                    )}
                    <Button kind={missed.length > 0 ? 'default' : 'primary'} onClick={() => deal(round)}>
                      Go round again
                    </Button>
                  </>
                }
              >
                {said.length > 0 ? `You got ${right} of ${said.length} right.` : 'You did not answer any this time.'}
              </EmptyState>
            </Panel>
            {byOpening.length > 0 && (
              <Panel flush title="What is sticking">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Opening</th>
                      <th className="r w-[18%]">Right</th>
                      <th className="r w-[18%]">Tries</th>
                      <th className="r w-[18%]">New</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byOpening.map(score => (
                      <tr key={score.key}>
                        <th scope="row">
                          <OpeningName openings={findPath(tree, score.key).map(node => node.opening)} />
                        </th>
                        <td className={`r ${score.correct / score.attempts < 0.5 ? 'text-loss' : 'text-win'}`}>
                          {Math.round((100 * score.correct) / score.attempts)}%
                        </td>
                        <td className="r">{score.attempts}</td>
                        <td className="r">{score.total - score.tried}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            )}
          </>
        )}
      </>
    )
  }

  /* ---------------------------------------------------------------- the set-up */

  if (cards.length === 0) {
    return (
      <>
        {head()}
        <Panel>
          <EmptyState title="Nothing prepared yet" action={<Button href="/openings/repertoire">Open your repertoire</Button>}>
            Save the moves you play, and they are asked here one at a time.
          </EmptyState>
        </Panel>
      </>
    )
  }

  const { after } = filter
  const inRecord = inLines.filter(card => matchesOpeningFilter(card, filter, 'slips'))
  return (
    <>
      {head({
        query: slice.query,
        apply: params => {
          setFilter(readOpeningFilter(params))
          slice.bar.setFilters(readFilters(params))
        },
      })}
      <Goal userId={userId} today={today} goal={goal} onGoal={setGoal} />
      <DrillSetup
        narrowed={filter.record.length > 0 || filter.slips !== null || after !== null}
        onReset={() => setFilter(NO_OPENING_FILTER)}
        count={matching.length}
        noun="move"
        onStart={() => deal(matching)}
      >
        {after && (
          <FilterRow label="Only the moves after">
            <RemovableTag onRemove={() => setFilter(current => ({ ...current, after: null }))}>
              {formatMoves(after.line)}
            </RemovableTag>
          </FilterRow>
        )}
        <RecordRow
          stats={inLines.filter(card => matchesOpeningFilter(card, filter, 'record')).map(card => card.stat)}
          picked={filter.record}
          onChange={record => setFilter(current => ({ ...current, record }))}
          noun="move"
        />
        <FilterRow label="In your games" title="Where you played something else than the move you had prepared">
          {SLIPS.map(({ value, label, title }) => {
            const count = inRecord.filter(card => (value === 'any' ? card.slips.length > 0 : toReinforce(card))).length
            const on = filter.slips === value
            return (
              <Chip
                key={value}
                active={on}
                disabled={count === 0 && !on}
                count={count}
                title={title}
                onClick={() => setFilter(current => ({ ...current, slips: on ? null : value }))}
              >
                {label}
              </Chip>
            )
          })}
        </FilterRow>
        <div className="flex flex-col gap-2 min-w-0">
          <span className="text-sm font-medium text-ink">
            Openings and games
            <Info label="What these filters do">
              The opening and the colour pick which moves are asked. The other filters only say which of your games are
              looked at for mistakes.
            </Info>
          </span>
          <FilterBar {...slice.bar} colorPicked={after !== null} />
        </div>
      </DrillSetup>
    </>
  )
}
