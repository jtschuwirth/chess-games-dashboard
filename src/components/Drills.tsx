'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import DrillDialog, { type DrillOffer } from '@/components/DrillDialog'
import DrillSetup, { RecordRow } from '@/components/DrillSetup'
import FilterRow from '@/components/FilterRow'
import { LoadError, errorText } from '@/components/PageShell'
import PracticeBoard from '@/components/PracticeBoard'
import { useAddress, type TrainingProps } from '@/components/PracticeHead'
import Modal from '@/components/Modal'
import Panel from '@/components/Section'
import TagFilterRows from '@/components/TagFilterRows'
import TagPills from '@/components/TagPills'
import TryList from '@/components/TryList'
import { LINK } from '@/components/ui'
import Segmented from '@/components/ui/Segmented'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import { answersTwice } from '@/lib/changed-reads'
import { readRecordFilter, shuffleByWeight } from '@/lib/drill'
import { ORIGIN_LABEL, drillStat, matchesPosition, originLink, type DrillFilter } from '@/lib/drill-position'
import { getDrills, getVocabulary, saveDrillTry } from '@/lib/firestore'
import { MAIA_MAX, lazyMaia, stockfishBot } from '@/lib/maia'
import { reachedGoal, triesAt, withTry } from '@/lib/practice'
import { readTags } from '@/lib/study-tags'
import { flatTags, type TagGroup } from '@/lib/tags'
import { COLOR_LABEL, type DrillGoal, type DrillOrigin, type DrillPosition, type PracticeGame } from '@/types/chess'

const NO_FILTER: DrillFilter = { goal: null, from: [], tags: [], record: [] }
const KINDS = Object.keys(ORIGIN_LABEL) as DrillOrigin['kind'][]
/** How many rows show before the rest are asked for. */
const PAGE = 30

/** Every game played on a drill, newest first. All are from its position, whatever their move counters say. */
const gamesOf = (drill: DrillPosition) => Object.values(drill.practice ?? {}).sort((a, b) => b.at - a.at)

/** `ptag` and not `tag`, which is the games' own filter in Practice. */
function readDrills(params: URLSearchParams): DrillFilter {
  const goal = params.get('goal')
  const from = (params.get('of') ?? '').split(',')
  return {
    goal: goal === 'win' || goal === 'draw' ? goal : null,
    from: KINDS.filter(kind => from.includes(kind)),
    tags: readTags(params.getAll('ptag')),
    record: readRecordFilter(params),
  }
}

const byWeight = (drills: DrillPosition[]) =>
  shuffleByWeight(drills.map(drill => ({ key: drill.id, stat: drillStat(drill), drill })), Date.now()).map(one => one.drill)

/**
 * The positions you picked, wherever they came from, played out against the engine one after
 * another. Under the filters is the list they leave, which is what Start plays.
 */
export default function Drills({ userId, address, head }: TrainingProps) {
  const [drills, setDrills] = useState<DrillPosition[] | null>(null)
  const [vocabulary, setVocabulary] = useState<TagGroup[]>([])
  const [filter, setFilter] = useState<DrillFilter>(() => readDrills(address))
  const [atOnce] = useState(() => address.has('start'))
  const [maia] = useState(lazyMaia)
  useEffect(() => () => maia.close(), [maia])
  /** The positions being played, dealt once: the next must not move while you play this one. */
  const [queue, setQueue] = useState<DrillPosition[] | null>(null)
  const [index, setIndex] = useState(0)
  /** First tries since the last Start. */
  const [results, setResults] = useState<boolean[]>([])
  const [offer, setOffer] = useState<DrillOffer | null>(null)
  const [limit, setLimit] = useState(PAGE)
  /** The position whose games are being looked back at. */
  const [looking, setLooking] = useState<DrillPosition | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const drillsRead = answersTwice<DrillPosition[]>(setDrills)
      const loaded = await getDrills(userId, { onFresh: drillsRead.onFresh })
      // after them, since moving old drills over brings their tags along
      const tagsRead = answersTwice<TagGroup[]>(setVocabulary)
      tagsRead.first(await getVocabulary(userId, 'drills', { onFresh: tagsRead.onFresh }))
      drillsRead.first(loaded)
      setLoadError(null)
      if (atOnce) {
        const asked = loaded.filter(drill => matchesPosition(drill, filter))
        if (asked.length > 0) setQueue(current => current ?? byWeight(asked))
      }
    } catch (caught) {
      setLoadError(errorText(caught, 'Could not load your drills.'))
    }
    // the filter is only read for the deal the address asked for
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, atOnce])

  useEffect(() => {
    // the state is set once the read has answered, never in this effect
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  const query = useMemo(() => {
    const next = new URLSearchParams({ drill: 'play' })
    if (filter.goal) next.set('goal', filter.goal)
    if (filter.from.length > 0) next.set('of', filter.from.join(','))
    for (const tag of filter.tags) next.append('ptag', tag)
    if (filter.record.length > 0) next.set('record', filter.record.join(','))
    return next.toString()
  }, [filter])
  useAddress(query, address)

  const matching = useMemo(() => (drills ?? []).filter(drill => matchesPosition(drill, filter)), [drills, filter])
  const tagged = useMemo(
    () => (drills ?? []).filter(drill => matchesPosition(drill, filter, 'tags')).map(drill => drill.tags),
    [drills, filter],
  )
  const tags = useMemo(() => flatTags(vocabulary), [vocabulary])

  if (!drills) {
    return (
      <>
        {head()}
        {loadError ? <LoadError message={loadError} onRetry={load} /> : <Skeleton rows={6} />}
      </>
    )
  }

  const narrowed = Boolean(filter.goal) || filter.from.length + filter.tags.length + filter.record.length > 0
  const card = queue?.[index]

  function start(asked: DrillPosition[]) {
    setQueue(asked.length > 1 ? byWeight(asked) : asked)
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
    setDrills(current => current && withTry(current, card.id, played))
    return saveDrillTry(userId, card.id, played)
  }

  function changed(id: string, drill: DrillPosition | null) {
    setDrills(current => {
      const list = current ?? []
      if (!drill) return list.filter(one => one.id !== id)
      return list.some(one => one.id === id) ? list.map(one => (one.id === id ? drill : one)) : [drill, ...list]
    })
    // a tag made in the dialog is not in the list this page read
    getVocabulary(userId, 'drills').then(setVocabulary).catch(() => {})
  }

  const inGoal = drills.filter(drill => matchesPosition(drill, filter, 'goal'))
  const inFrom = drills.filter(drill => matchesPosition(drill, filter, 'from'))
  const goalCount = (goal: DrillGoal) => inGoal.filter(drill => drill.goal === goal).length
  const addOwn = (
    <Button
      kind={drills.length === 0 ? 'primary' : 'default'}
      icon="plus"
      onClick={() => setOffer({ name: '', origin: { kind: 'own' } })}
    >
      Add a position
    </Button>
  )

  return (
    <>
      {head({ query, apply: params => setFilter(readDrills(params)) })}

      {results.length > 0 && !card && (
        <Notice tone={results.every(Boolean) ? 'good' : undefined}>
          {results.filter(Boolean).length} of {results.length} right.
        </Notice>
      )}

      {drills.length === 0 ? (
        <Panel>
          <EmptyState title="Nothing to drill yet" action={addOwn}>
            Press Add to drills on a position in a game, a mistake, a pattern or an exercise. Or add one you remember.
          </EmptyState>
        </Panel>
      ) : (
        <>
          <DrillSetup
            narrowed={narrowed}
            onReset={() => setFilter(NO_FILTER)}
            count={matching.length}
            noun="position"
            onStart={() => start(matching)}
          >
            <TagFilterRows
              every
              tagged={tagged}
              picked={filter.tags}
              onChange={next => setFilter(current => ({ ...current, tags: next }))}
              noun="position"
              groups={vocabulary}
            />
            <FilterRow label="From">
              {KINDS.map(kind => {
                const on = filter.from.includes(kind)
                const count = inFrom.filter(drill => drill.origin.kind === kind).length
                return (
                  <Chip
                    key={kind}
                    active={on}
                    disabled={count === 0 && !on}
                    title={`${count} position${count === 1 ? '' : 's'}`}
                    onClick={() =>
                      setFilter(current => ({
                        ...current,
                        from: KINDS.filter(one => (one === kind) !== current.from.includes(one)),
                      }))
                    }
                  >
                    {ORIGIN_LABEL[kind]}
                  </Chip>
                )
              })}
            </FilterRow>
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
            <RecordRow
              stats={drills.filter(drill => matchesPosition(drill, filter, 'record')).map(drillStat)}
              picked={filter.record}
              onChange={record => setFilter(current => ({ ...current, record }))}
              noun="position"
            />
          </DrillSetup>

          <Panel
            flush
            title={`${matching.length} position${matching.length === 1 ? '' : 's'}`}
            actions={
              <>
                <Button kind="quiet" href="/settings?tab=tags&kind=drills">
                  Manage tags
                </Button>
                {addOwn}
              </>
            }
          >
            {matching.length === 0 ? (
              <EmptyState title="No positions match">Take a filter off to see more.</EmptyState>
            ) : (
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Position</th>
                    <th className="hide-m w-[16%]">From</th>
                    <th className="r w-[14%]">Right</th>
                    <th className="w-[1%]" aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {matching.slice(0, limit).map(drill => {
                    const stat = drillStat(drill)
                    const link = originLink(drill.origin)
                    return (
                      <tr key={drill.id}>
                        <th scope="row">
                          {drill.name}
                          <span className="block text-xs font-normal text-ink-3">
                            {COLOR_LABEL[drill.color]}, {drill.goal === 'win' ? 'to win' : 'to draw'}, against{' '}
                            {drill.bot === 'maia' ? `Maia ${MAIA_MAX}` : 'Stockfish'}
                          </span>
                          {drill.tags.length > 0 && (
                            <span className="flex gap-1.5 flex-wrap mt-1.5">
                              <TagPills tags={drill.tags} vocabulary={tags} />
                            </span>
                          )}
                        </th>
                        <td className="hide-m">
                          {link ? (
                            <Link href={link.href} title={link.label} className={LINK}>
                              {ORIGIN_LABEL[drill.origin.kind]}
                            </Link>
                          ) : (
                            ORIGIN_LABEL.own
                          )}
                        </td>
                        <td className="r whitespace-nowrap">
                          {stat ? (
                            <span className={stat.lastCorrect ? '' : 'text-loss'} title={stat.lastCorrect ? undefined : 'Wrong last time'}>
                              {stat.correct} of {stat.attempts}
                            </span>
                          ) : (
                            <span className="text-ink-3">New</span>
                          )}
                        </td>
                        <td className="r">
                          <span className="inline-flex gap-1">
                            {gamesOf(drill).length > 0 && (
                              <Button
                                kind="quiet"
                                icon="chart"
                                title="Analyse your games from here"
                                aria-label={`Analyse your games from ${drill.name}`}
                                onClick={() => setLooking(drill)}
                              />
                            )}
                            <Button
                              kind="quiet"
                              icon="play"
                              title="Play this one"
                              aria-label={`Play ${drill.name}`}
                              onClick={() => start([drill])}
                            />
                            <Button
                              kind="quiet"
                              icon="edit"
                              title="Edit"
                              aria-label={`Edit ${drill.name}`}
                              onClick={() => setOffer(drill)}
                            />
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
            {matching.length > limit && (
              <div className="px-4 nav:px-5 py-3 border-t border-line">
                <Button kind="default" onClick={() => setLimit(now => now + PAGE)}>
                  Show {Math.min(PAGE, matching.length - limit)} more
                </Button>
              </div>
            )}
          </Panel>
        </>
      )}

      <Modal open={looking !== null} onClose={() => setLooking(null)} title={looking?.name ?? 'Your games'} width="40rem">
        {looking && (
          <div className="p-5 flex flex-col gap-3">
            <p className="text-sm text-ink-3">Press a game to go through it on the board.</p>
            <TryList tries={gamesOf(looking)} />
          </div>
        )}
      </Modal>

      <DrillDialog userId={userId} offer={offer} onClose={() => setOffer(null)} onChanged={changed} />

      {queue && card && (
        <PracticeBoard
          key={card.id}
          from={card}
          setup={{ bot: card.bot ?? 'stockfish', level: card.bot === 'maia' ? MAIA_MAX : 0, control: '', color: card.color }}
          maia={card.bot === 'maia' ? maia : stockfishBot}
          tries={triesAt(drills.find(drill => drill.id === card.id)?.practice, card.fen)}
          onFinished={finished}
          onLeave={() => setQueue(null)}
          drill={{
            goal: card.goal,
            name: card.name,
            place: `${index + 1} of ${queue.length}`,
            last: index + 1 === queue.length,
            source: originLink(card.origin),
            onNext: next,
          }}
        />
      )}
    </>
  )
}
