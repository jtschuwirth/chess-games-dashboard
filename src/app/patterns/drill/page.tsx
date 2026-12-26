'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import FilterRow from '@/components/FilterRow'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import PatternLineCard from '@/components/PatternLineCard'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import Panel from '@/components/Section'
import TagFilterRows from '@/components/TagFilterRows'
import PageHeader from '@/components/ui/PageHeader'
import Segmented from '@/components/ui/Segmented'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import { useCrumb } from '@/lib/use-crumb'
import { withFrom } from '@/lib/nav'
import { playLabel, sideToMove } from '@/lib/board'
import { answersTwice } from '@/lib/changed-reads'
import { RECORD_HINT, RECORD_LABEL, RECORD_STATES, inRecordState, readRecordFilter } from '@/lib/drill'
import { getOpenings, getPatterns, getVocabulary, savePatternDrill } from '@/lib/firestore'
import { readTags } from '@/lib/study-tags'
import type { TagGroup } from '@/lib/tags'
import { openingLabel } from '@/lib/opening'
import { emptyTree, fenAt, type MoveTree, type Path } from '@/lib/movetree'
import {
  LADDER,
  cardsOf,
  dealOrder,
  drillCards,
  judge,
  matchesPatternDrill,
  reschedule,
  type PatternAnswer,
  type PatternCard,
  type PatternDrillFilter,
} from '@/lib/pattern-drill'
import type { OpeningLine, PatternDrillStat, PatternRecord } from '@/types/chess'

/** The board as it currently stands, and the card it belongs to. */
interface Scratch {
  key: string
  tree: MoveTree
  path: Path
}

const NO_FILTER: PatternDrillFilter = { tags: [], record: [], due: true }

/**
 * The boundary drill: does the pattern still work here?
 *
 * The one question about a pattern whose answer you cannot get from having memorised its
 * diagram. Each card is a point you wrote under 3a or 3b, and the section it sits in is
 * the answer — so this is marked rather than self-graded, and it works on every write-up
 * already taken apart without a single new field being filled in.
 *
 * A point carrying a position is shown as a **board** and you have to find the change
 * yourself; one without is shown as the sentence you wrote. The first is the real
 * exercise and the second is what the method gives you for free, which is why adding a
 * FEN upgrades a card rather than creating one.
 *
 * The question asks for the reason as well, which is the half nothing here can mark. It
 * is asked on **every** card, written or not: making the prompt depend on whether a
 * reason is stored would tell you something about the answer before you had given one.
 *
 * Two screens, as Practice is: the first picks which questions and the second asks them.
 * One pattern's own drill, `?pattern=`, goes straight to the second, and works on a
 * pattern left out of the rest.
 */
function DrillBody({ userId }: { userId: string }) {
  /** One pattern's cards alone, from its own page. */
  const params = useSearchParams()
  const only = params.get('pattern')
  const crumb = useCrumb({ href: '/patterns', label: 'Patterns' })
  const [patterns, setPatterns] = useState<PatternRecord[] | null>(null)
  /*
    The saved lines, for the one thing a line card needs that the pattern cannot say:
    which openings it is filed under. A handful of documents, read once, and the names
    are what turns a board out of its game into "this is the Catalan".
  */
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [vocabulary, setVocabulary] = useState<TagGroup[]>([])
  const [filter, setFilter] = useState<PatternDrillFilter>(() => ({
    tags: readTags(params.getAll('tag')),
    record: readRecordFilter(new URLSearchParams(params.toString())),
    due: params.get('when') !== 'all',
  }))
  /** The questions being asked, taken once: the next must not move while you look at this one. */
  const [queue, setQueue] = useState<PatternCard[] | null>(null)
  /** What has been answered since the patterns were read, by card. */
  const [stats, setStats] = useState<Record<string, PatternDrillStat>>({})
  const [loadError, setLoadError] = useState<string | null>(null)
  const [index, setIndex] = useState(0)
  const [said, setSaid] = useState<PatternAnswer | null>(null)
  /** Answers from this session, layered over the queue rather than written back into it. */
  const [answered, setAnswered] = useState<Record<string, boolean>>({})
  /**
   * Cards passed over, counted and otherwise forgotten.
   *
   * A skip writes **nothing**: it is not a miss, which would drop the card to the bottom
   * of the ladder, and it is not a pass, which would push it out — it is "not this one",
   * and the card stays exactly as due as it was. So this is a count for the end of the
   * session and nothing else.
   */
  const [skipped, setSkipped] = useState<string[]>([])
  /** Moves played on the card in front of you, thrown away when it goes. */
  const [scratch, setScratch] = useState<Scratch | null>(null)
  const [now] = useState(() => Date.now())

  const load = useCallback(() => {
    const tagsRead = answersTwice<TagGroup[]>(setVocabulary)
    return Promise.all([
      getPatterns(userId),
      getOpenings(userId),
      getVocabulary(userId, 'patterns', { onFresh: tagsRead.onFresh }),
    ])
      .then(([loadedPatterns, loadedOpenings, loadedTags]) => {
        const found = only ? loadedPatterns.filter(entry => entry.id === only) : loadedPatterns
        setPatterns(found)
        if (only) setQueue(dealOrder(found.flatMap(cardsOf).filter(card => card.due <= now)))
        setOpenings(loadedOpenings)
        tagsRead.first(loadedTags)
        setLoadError(null)
      })
      .catch(caught => setLoadError(errorText(caught, 'Could not load your patterns.')))
  }, [userId, only, now])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (only) return
    // the rest of the address stays: it says where Back goes
    const query = new URLSearchParams(window.location.search)
    for (const key of ['tag', 'record', 'when']) query.delete(key)
    for (const tag of filter.tags) query.append('tag', tag)
    if (filter.record.length > 0) query.set('record', filter.record.join(','))
    if (!filter.due) query.set('when', 'all')
    const text = query.toString()
    window.history.replaceState(null, '', window.location.pathname + (text && `?${text}`))
  }, [filter, only])

  /** Everything that can be asked. Replaying the examples is the slow half, so answers are laid over it. */
  const written = useMemo(
    () => (patterns ? (only ? patterns.flatMap(cardsOf) : drillCards(patterns)) : []),
    [patterns, only],
  )
  const cards = useMemo(
    () =>
      written.map(entry => {
        const stat = stats[entry.key]
        return stat ? { ...entry, stat, due: stat.due } : entry
      }),
    [written, stats],
  )
  const matching = useMemo(
    () => cards.filter(entry => matchesPatternDrill(entry, filter, now)),
    [cards, filter, now],
  )
  const tagged = useMemo(
    () => cards.filter(entry => matchesPatternDrill(entry, filter, now, 'tags')).map(entry => entry.tags),
    [cards, filter, now],
  )

  const card: PatternCard | undefined = queue?.[index]

  /**
   * The card's own position, untouched.
   *
   * The scratch board is matched to the card by key rather than cleared when the card
   * moves on, so there is no effect to synchronise and nothing of the last card's can
   * survive onto the next one's board.
   */
  const start = useMemo(() => emptyTree(card?.fen ?? undefined), [card?.fen])
  const live = card && scratch?.key === card.key ? scratch : null
  const tree = live?.tree ?? start
  const path = live?.path ?? []

  /**
   * An updater, like every edit in this app, and for the reason written down twice
   * already: playing a move calls `onPath` and then `onTree` in the same React batch,
   * and two plain sets computed from the same render would lose the first of them.
   */
  function onBoard(update: (current: Scratch) => Scratch) {
    if (!card) return
    const key = card.key
    setScratch(current =>
      update(current?.key === key ? current : { key, tree: start, path: [] }),
    )
  }

  if (loadError) return <LoadError message={loadError} onRetry={load} />
  if (!patterns) return <Skeleton rows={6} />

  const right = card && card.kind === 'boundary' && said !== null ? judge(card, said) : null

  /**
   * One recorder, because both kinds of card land here and a second copy is a second
   * place to forget the session's own tally or the ladder.
   */
  async function record(answeredCard: PatternCard, correct: boolean) {
    const stat = reschedule(answeredCard.stat, correct, Date.now())
    setAnswered(current => ({ ...current, [answeredCard.key]: correct }))
    setStats(current => ({ ...current, [answeredCard.key]: stat }))

    try {
      await savePatternDrill(userId, answeredCard.patternId, answeredCard.pointId, stat)
    } catch {
      // the answer is on screen either way; a failed write costs this card's place in
      // the ladder, not the session
    }
  }

  function answer(choice: PatternAnswer) {
    if (!card || card.kind !== 'boundary' || said !== null) return
    setSaid(choice)
    record(card, judge(card, choice))
  }

  /**
   * On past this card. One place, because answering and skipping both do it and a second
   * copy is a second chance to forget to clear the reveal.
   */
  function next() {
    setSaid(null)
    setIndex(current => current + 1)
  }

  function skip() {
    if (!card) return
    setSkipped(current => (current.includes(card.key) ? current : [...current, card.key]))
    next()
  }

  function startDrill() {
    setQueue(dealOrder(matching))
    setIndex(0)
    setSaid(null)
    setAnswered({})
    setSkipped([])
    setScratch(null)
  }

  if (!queue) {
    const inRecord = cards.filter(entry => matchesPatternDrill(entry, filter, now, 'record'))
    const inWhen = cards.filter(entry => matchesPatternDrill(entry, filter, now, 'due'))
    const from = new Set(matching.map(entry => entry.patternId)).size
    const narrowed = filter.tags.length > 0 || filter.record.length > 0 || !filter.due
    return (
      <>
        <PageHeader title="Drill patterns" crumb={crumb} sub="Pick which patterns to be asked about." />
        {cards.length === 0 ? (
          <EmptyState title="Nothing to ask yet" action={<Button href="/patterns">Back to patterns</Button>}>
            Write what stops a pattern working and what it survives, or add an example to one filed under an
            opening. Patterns left out of the drill are not asked.
          </EmptyState>
        ) : (
          <div className="grid gap-6 nav:grid-cols-[minmax(0,1fr)_320px] items-start">
            <Panel
              flush
              title="Narrow them down"
              actions={
                narrowed && (
                  <Button kind="quiet" onClick={() => setFilter(NO_FILTER)}>
                    Reset
                  </Button>
                )
              }
            >
              <div className="p-4 nav:p-5 flex flex-col gap-5">
                <FilterRow label="When">
                  <Segmented
                    label="When"
                    options={[
                      { value: true, label: `Due now, ${inWhen.filter(entry => entry.due <= now).length}` },
                      {
                        value: false,
                        label: `All, ${inWhen.length}`,
                        title: 'A right answer before its time is practice and does not move its next date',
                      },
                    ]}
                    value={filter.due}
                    onChange={due => setFilter(current => ({ ...current, due }))}
                  />
                </FilterRow>
                <TagFilterRows
                  tagged={tagged}
                  picked={filter.tags}
                  onChange={tags => setFilter(current => ({ ...current, tags }))}
                  noun="question"
                  groups={vocabulary}
                />
                <FilterRow label="Your record" title="How you did on these questions before">
                  {RECORD_STATES.map(state => {
                    const on = filter.record.includes(state)
                    const count = inRecord.filter(entry => inRecordState(entry.stat, state)).length
                    return (
                      <Chip
                        key={state}
                        active={on}
                        disabled={count === 0 && !on}
                        title={`${RECORD_HINT[state]}: ${count} question${count === 1 ? '' : 's'}`}
                        onClick={() =>
                          setFilter(current => ({
                            ...current,
                            record: RECORD_STATES.filter(other => (other === state) !== current.record.includes(other)),
                          }))
                        }
                      >
                        {RECORD_LABEL[state]}
                      </Chip>
                    )
                  })}
                </FilterRow>
              </div>
            </Panel>
            <div className="max-nav:sticky max-nav:bottom-0 max-nav:z-20 max-nav:-mx-4 nav:sticky nav:top-6">
              <section className="bg-surface border border-line max-nav:border-x-0 max-nav:border-b-0 nav:rounded-card px-4 py-3 nav:p-5 flex nav:flex-col max-nav:items-center gap-4">
                <div className="max-nav:shrink-0">
                  <div className="text-lg nav:text-2xl font-semibold text-ink">{matching.length}</div>
                  <div className="text-sm text-ink-3">
                    question{matching.length === 1 ? '' : 's'} from {from} pattern
                    {from === 1 ? '' : 's'}
                  </div>
                </div>
                <Button size="lg" className="w-full" disabled={matching.length === 0} onClick={startDrill}>
                  Start drilling
                </Button>
              </section>
            </div>
          </div>
        )}
      </>
    )
  }

  const total = queue.length
  const done = Object.keys(answered).length
  const got = Object.values(answered).filter(Boolean).length

  /** The saved lines a pattern names, by the label every other screen gives them. */
  function openingNames(ids: string[]): string[] {
    return ids
      .map(id => openings.find(line => line.id === id))
      .filter((line): line is OpeningLine => Boolean(line))
      .map(openingLabel)
  }

  /**
   * On to the next, and the write-up behind this one.
   *
   * One copy rather than one per kind of card: the two ask different questions and
   * finish identically, and a second set of controls would be a second place for
   * `Finish` to stop meaning the end of the queue.
   */
  /* a render function, not a component: one defined during render remounts every time */
  function controls() {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <Button onClick={next}>{index + 1 < total ? 'Next' : 'Finish'}</Button>
        <Button kind="quiet" href={withFrom(`/patterns/${card!.patternId}`, '/patterns/drill')}>
          Open the pattern
        </Button>
      </div>
    )
  }

  /** Quiet, because it is not a third answer. */
  function skipButton() {
    return (
      <Button kind="quiet" onClick={skip} title="Nothing is recorded and it stays due">
        Skip
      </Button>
    )
  }

  // said once, or a drill silent about them would read as having marked them wrong
  const skippedLine =
    skipped.length === 0
      ? ''
      : ` You skipped ${skipped.length}. Nothing was recorded, so ${skipped.length === 1 ? 'it is' : 'they are'} as due as before.`

  return (
    <>
      <PageHeader
        title={only && patterns[0] ? `Drill ${patterns[0].name}` : 'Drill patterns'}
        crumb={crumb}
        sub={card && `${index + 1} of ${total}${done > 0 ? `, ${got} of ${done} right` : ''}`}
        actions={
          !only && (
            <Button kind="default" onClick={() => setQueue(null)}>
              Choose questions
            </Button>
          )
        }
      />

      {!card ? (
        <EmptyState
          title={done > 0 ? `${got} of ${done} right` : skipped.length > 0 ? 'Nothing answered' : 'Nothing due'}
          action={<Button href="/patterns">Back to patterns</Button>}
        >
          {cards.length === 0
            ? 'Nothing to ask yet. Write what stops a pattern working and what it survives, or add an example to one filed under an opening.'
            : done > 0
              ? `That is all of them. A right answer comes back after ${LADDER.join(', ')} days in turn, a miss tomorrow.${skippedLine}`
              : skipped.length > 0
                ? skippedLine.trim()
                : 'Everything is scheduled ahead. Come back when something falls due.'}
        </EmptyState>
      ) : card.kind === 'line' ? (
        <PatternLineCard
          key={card.key}
          card={card}
          openings={openingNames(card.openingIds)}
          onAnswered={correct => record(card, correct)}
        >
          {over => (over ? controls() : skipButton())}
        </PatternLineCard>
      ) : (
        /* the pattern is named and the change is not: finding what moved is the exercise */
        <div className={card.fen ? 'grid nav:grid-cols-2 gap-6 items-start' : 'max-w-[640px]'}>
          {card.fen && (
            <div className="min-w-0 flex flex-col gap-2">
              {/* playable, to work the answer out by pushing the pieces; nothing here is kept */}
              <MoveTreeBoard
                key={card.key}
                tree={tree}
                path={path}
                onPath={next => onBoard(board => ({ ...board, path: next }))}
                onTree={(next, at) => onBoard(board => ({ ...board, tree: next, path: at }))}
                orientation={sideToMove(card.fen)}
              />
              {tree.children.length > 0 && (
                <Button kind="quiet" size="sm" className="self-start -ml-2.5" onClick={() => setScratch(null)}>
                  Back to the position
                </Button>
              )}
            </div>
          )}

          <Panel title={card.patternName} meta={card.fen ? playLabel(sideToMove(fenAt(tree, path))) : undefined}>
            {card.fen ? (
              <p className="text-base text-ink-2">
                Something has changed. Does the pattern still work here, and why?
              </p>
            ) : (
              <>
                <p className="text-md text-ink">{card.text}</p>
                <p className="text-base text-ink-2">With this change, does the pattern still work, and why?</p>
              </>
            )}

            {said === null ? (
              <div className="flex items-center gap-2 flex-wrap">
                <Button kind="default" onClick={() => answer('works')}>
                  It still works
                </Button>
                <Button kind="default" onClick={() => answer('fails')}>
                  It stops working
                </Button>
                {skipButton()}
              </div>
            ) : (
              <>
                <Notice tone={right ? 'good' : 'bad'}>
                  {right ? 'Right.' : 'No.'} It {card.answer === 'works' ? 'still works' : 'stops working'}.
                </Notice>
                {/* only where the board asked: without one the sentence was the question */}
                {card.fen && <p className="text-base text-ink">{card.text}</p>}
                {card.why && <p className="text-base text-ink-2">{card.why}</p>}
                {controls()}
              </>
            )}
          </Panel>
        </div>
      )}
    </>
  )
}

export default function PatternDrillPage() {
  return (
    <PageShell title="Drill patterns" tab="Pattern drill" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={6} />}>
          <DrillBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
