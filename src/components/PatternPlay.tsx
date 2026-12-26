'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import DrillSetup, { RecordRow } from '@/components/DrillSetup'
import FilterRow from '@/components/FilterRow'
import { LoadError, errorText } from '@/components/PageShell'
import PracticeBoard from '@/components/PracticeBoard'
import { useAddress, type TrainingProps } from '@/components/PracticeHead'
import TagFilterRows from '@/components/TagFilterRows'
import Segmented from '@/components/ui/Segmented'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import { answersTwice } from '@/lib/changed-reads'
import { readRecordFilter, shuffleByWeight } from '@/lib/drill'
import { getPatterns, getVocabulary, savePatternPractice } from '@/lib/firestore'
import { MAIA_MAX, lazyMaia, stockfishBot } from '@/lib/maia'
import { matchesPlay, playCardsOf, type PlayCard, type PlayFilter } from '@/lib/pattern-play'
import { reachedGoal, triesAt, withTry } from '@/lib/practice'
import { readTags } from '@/lib/study-tags'
import type { TagGroup } from '@/lib/tags'
import type { DrillGoal, PatternRecord, PracticeGame } from '@/types/chess'

const NO_FILTER: PlayFilter = { goal: null, patterns: [], tags: [], record: [] }

function readPlay(params: URLSearchParams): PlayFilter {
  const goal = params.get('goal')
  return {
    goal: goal === 'win' || goal === 'draw' ? goal : null,
    patterns: params.getAll('pattern'),
    tags: readTags(params.getAll('ptag')),
    record: readRecordFilter(params),
  }
}

/**
 * Endgames and other positions played out against the engine, one after another: the examples
 * of your patterns that are marked to win or to draw, each against the opponent it names.
 *
 * `pattern` in the address picks one and `start` deals it at once, which is how a pattern's
 * page opens it.
 */
export default function PatternPlay({ userId, address, head }: TrainingProps) {
  const [patterns, setPatterns] = useState<PatternRecord[] | null>(null)
  const [vocabulary, setVocabulary] = useState<TagGroup[]>([])
  const [filter, setFilter] = useState<PlayFilter>(() => readPlay(address))
  const [atOnce] = useState(() => address.has('start'))
  const [maia] = useState(lazyMaia)
  useEffect(() => () => maia.close(), [maia])
  /** The positions being played, dealt once: the next must not move while you play this one. */
  const [queue, setQueue] = useState<PlayCard[] | null>(null)
  const [index, setIndex] = useState(0)
  /** First tries since the last Start. */
  const [results, setResults] = useState<boolean[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(() => {
    const tagsRead = answersTwice<TagGroup[]>(setVocabulary)
    return Promise.all([
      getPatterns(userId),
      getVocabulary(userId, 'patterns', { onFresh: tagsRead.onFresh }),
    ])
      .then(([loaded, tags]) => {
        setPatterns(loaded)
        tagsRead.first(tags)
        setLoadError(null)
        if (atOnce) {
          const asked = loaded.flatMap(playCardsOf).filter(card => matchesPlay(card, filter))
          if (asked.length > 0) setQueue(current => current ?? shuffleByWeight(asked, Date.now()))
        }
      })
      .catch(caught => setLoadError(errorText(caught, 'Could not load your patterns.')))
    // the filter is only read for the deal the address asked for
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, atOnce])

  useEffect(() => {
    load()
  }, [load])

  const query = useMemo(() => {
    const next = new URLSearchParams({ drill: 'play' })
    if (filter.goal) next.set('goal', filter.goal)
    for (const id of filter.patterns) next.append('pattern', id)
    for (const tag of filter.tags) next.append('ptag', tag)
    if (filter.record.length > 0) next.set('record', filter.record.join(','))
    return next.toString()
  }, [filter])
  useAddress(query, address)

  const cards = useMemo(() => (patterns ?? []).flatMap(playCardsOf), [patterns])
  const matching = useMemo(() => cards.filter(card => matchesPlay(card, filter)), [cards, filter])
  const tagged = useMemo(
    () => cards.filter(card => matchesPlay(card, filter, 'tags')).map(card => card.tags),
    [cards, filter],
  )

  if (!patterns) {
    return (
      <>
        {head()}
        {loadError ? <LoadError message={loadError} onRetry={load} /> : <Skeleton rows={6} />}
      </>
    )
  }

  const narrowed = Boolean(filter.goal) || filter.patterns.length + filter.tags.length + filter.record.length > 0

  const card = queue?.[index]

  function start() {
    setQueue(shuffleByWeight(matching, Date.now()))
    setIndex(0)
    setResults([])
  }

  function next() {
    if (queue && index + 1 < queue.length) setIndex(index + 1)
    else setQueue(null)
  }

  function finished(played: PracticeGame): Promise<void> {
    if (!card) return Promise.resolve()
    if (played.goal) setResults(current => [...current, reachedGoal(played.goal!, played.result)])
    setPatterns(current => current && withTry(current, card.patternId, played))
    return savePatternPractice(userId, card.patternId, played)
  }

  const inGoal = cards.filter(entry => matchesPlay(entry, filter, 'goal'))
  const inPatterns = cards.filter(entry => matchesPlay(entry, filter, 'patterns'))
  const drilled = patterns.filter(pattern => cards.some(entry => entry.patternId === pattern.id))
  const goalCount = (goal: DrillGoal) => inGoal.filter(entry => entry.goal === goal).length

  return (
    <>
      {head({ query, apply: params => setFilter(readPlay(params)) })}

      {results.length > 0 && !card && (
        <Notice tone={results.every(Boolean) ? 'good' : undefined}>
          {results.filter(Boolean).length} of {results.length} right.
        </Notice>
      )}

      {cards.length === 0 ? (
        <EmptyState title="Nothing to drill yet" action={<Button href="/patterns">Back to patterns</Button>}>
          Mark an example to win or to draw, under its board on the pattern&apos;s page. The button on a pattern in the list
          marks all of its examples at once.
        </EmptyState>
      ) : (
        <DrillSetup
          narrowed={narrowed}
          onReset={() => setFilter(NO_FILTER)}
          count={matching.length}
          noun="position"
          patterns={new Set(matching.map(entry => entry.patternId)).size}
          onStart={start}
        >
          <FilterRow label="Play for">
            <Segmented<DrillGoal | null>
              label="Play for"
              options={[
                { value: null, label: `Either, ${inGoal.length}` },
                { value: 'win', label: `A win, ${goalCount('win')}`, disabled: goalCount('win') === 0 },
                { value: 'draw', label: `A draw, ${goalCount('draw')}`, disabled: goalCount('draw') === 0 },
              ]}
              value={filter.goal}
              onChange={goal => setFilter(current => ({ ...current, goal }))}
            />
          </FilterRow>
          <TagFilterRows
            tagged={tagged}
            picked={filter.tags}
            onChange={tags => setFilter(current => ({ ...current, tags }))}
            noun="position"
            groups={vocabulary}
          />
          <FilterRow label="Patterns" title="Any of the ones picked">
            {drilled.map(({ id, name }) => {
              const on = filter.patterns.includes(id)
              const count = inPatterns.filter(entry => entry.patternId === id).length
              return (
                <Chip
                  key={id}
                  active={on}
                  disabled={count === 0 && !on}
                  title={`${count} position${count === 1 ? '' : 's'}`}
                  onClick={() =>
                    setFilter(current => ({
                      ...current,
                      patterns: on ? current.patterns.filter(entry => entry !== id) : [...current.patterns, id],
                    }))
                  }
                >
                  {name}
                </Chip>
              )
            })}
          </FilterRow>
          <RecordRow
            stats={cards.filter(entry => matchesPlay(entry, filter, 'record')).map(entry => entry.stat)}
            picked={filter.record}
            onChange={record => setFilter(current => ({ ...current, record }))}
            noun="position"
          />
        </DrillSetup>
      )}

      {queue && card && (
        <PracticeBoard
          key={card.key}
          from={card}
          setup={{ bot: card.bot, level: card.bot === 'maia' ? MAIA_MAX : 0, control: '', color: card.color }}
          maia={card.bot === 'maia' ? maia : stockfishBot}
          tries={triesAt(patterns.find(pattern => pattern.id === card.patternId)?.practice, card.fen)}
          onFinished={finished}
          onLeave={() => setQueue(null)}
          drill={{
            goal: card.goal,
            name: card.name,
            place: `${index + 1} of ${queue.length}`,
            last: index + 1 === queue.length,
            onNext: next,
          }}
        />
      )}
    </>
  )
}
