'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import DrillSetup, { RecordRow } from '@/components/DrillSetup'
import FilterRow from '@/components/FilterRow'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import PracticeBoard from '@/components/PracticeBoard'
import TagFilterRows from '@/components/TagFilterRows'
import PageHeader from '@/components/ui/PageHeader'
import Segmented from '@/components/ui/Segmented'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import { answersTwice } from '@/lib/changed-reads'
import { readRecordFilter, shuffleByWeight } from '@/lib/drill'
import { getPatterns, getVocabulary, savePatternPractice } from '@/lib/firestore'
import { stockfishBot } from '@/lib/maia'
import { matchesPlay, playCardsOf, type PlayCard, type PlayFilter } from '@/lib/pattern-play'
import { reachedGoal, triesAt, withTry } from '@/lib/practice'
import { readTags } from '@/lib/study-tags'
import type { TagGroup } from '@/lib/tags'
import { useCrumb } from '@/lib/use-crumb'
import type { DrillGoal, PatternRecord, PracticeGame } from '@/types/chess'

const NO_FILTER: PlayFilter = { goal: null, patterns: [], tags: [], record: [] }

/**
 * Endgames and other positions played out against Stockfish, one after another. A pattern is
 * drilled when it is marked to win or to draw, and each of its examples is a position.
 *
 * `?pattern=` picks one and `start` deals it at once, which is how a pattern's page opens it.
 */
function DrillBody({ userId }: { userId: string }) {
  const params = useSearchParams()
  const crumb = useCrumb({ href: '/patterns', label: 'Patterns' })
  const [patterns, setPatterns] = useState<PatternRecord[] | null>(null)
  const [vocabulary, setVocabulary] = useState<TagGroup[]>([])
  const [filter, setFilter] = useState<PlayFilter>(() => {
    const goal = params.get('goal')
    return {
      goal: goal === 'win' || goal === 'draw' ? goal : null,
      patterns: params.getAll('pattern'),
      tags: readTags(params.getAll('tag')),
      record: readRecordFilter(new URLSearchParams(params.toString())),
    }
  })
  const [atOnce] = useState(() => params.has('start'))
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

  useEffect(() => {
    // the rest of the address stays: it says where Back goes
    const query = new URLSearchParams(window.location.search)
    for (const key of ['goal', 'pattern', 'tag', 'record', 'start']) query.delete(key)
    if (filter.goal) query.set('goal', filter.goal)
    for (const id of filter.patterns) query.append('pattern', id)
    for (const tag of filter.tags) query.append('tag', tag)
    if (filter.record.length > 0) query.set('record', filter.record.join(','))
    const text = query.toString()
    window.history.replaceState(null, '', window.location.pathname + (text && `?${text}`))
  }, [filter])

  const cards = useMemo(() => (patterns ?? []).flatMap(playCardsOf), [patterns])
  const matching = useMemo(() => cards.filter(card => matchesPlay(card, filter)), [cards, filter])
  const tagged = useMemo(
    () => cards.filter(card => matchesPlay(card, filter, 'tags')).map(card => card.tags),
    [cards, filter],
  )

  if (loadError && !patterns) return <LoadError message={loadError} onRetry={load} />
  if (!patterns) return <Skeleton rows={6} />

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
      <PageHeader
        title="Drill patterns"
        crumb={crumb}
        sub="Play the position out against Stockfish. It ends when it is won, held or thrown away."
      />

      {results.length > 0 && !card && (
        <Notice tone={results.every(Boolean) ? 'good' : undefined}>
          {results.filter(Boolean).length} of {results.length} right.
        </Notice>
      )}

      {cards.length === 0 ? (
        <EmptyState title="Nothing to drill yet" action={<Button href="/patterns">Back to patterns</Button>}>
          Mark a pattern to win or to draw, from the target beside it in the list. Each of its examples is then a
          position to play.
        </EmptyState>
      ) : (
        <DrillSetup
          narrowed={Boolean(filter.goal) || filter.patterns.length + filter.tags.length + filter.record.length > 0}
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
          setup={{ bot: 'stockfish', level: 0, control: '', color: card.color }}
          maia={stockfishBot}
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
