'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import PageShell, { errorText } from '@/components/PageShell'
import { cardsOf, drillSummary } from '@/lib/internalise'
import PatternForm from '@/components/PatternForm'
import DrillGoalRow from '@/components/DrillGoalRow'
import InternaliseRow from '@/components/InternaliseRow'
import TagPills from '@/components/TagPills'
import Menu from '@/components/ui/Menu'
import Tag from '@/components/ui/Tag'
import Library, { ListRow } from '@/components/ui/Library'
import PageHeader from '@/components/ui/PageHeader'
import { Notice, Skeleton } from '@/components/ui/States'
import {
  getGames,
  getOpenings,
  getPatternTags,
  getPatterns,
  savePattern,
  setExampleDrill,
  setPatternDrillOff,
} from '@/lib/firestore'
import {
  DESCRIPTIONS,
  ESSENTIALS_SECTIONS,
  describedBy,
  drillGoals,
  normalizePattern,
  patternBody,
  pointsBySection,
  timesTagged,
  withDrillGoal,
} from '@/lib/pattern'
import type { Description } from '@/lib/pattern'
import {
  STUDY_TAG_SWATCH,
  offeredStudyTags,
  readTags,
  sectionsByTag,
  studyTagName,
  type StudyTag,
} from '@/lib/study-tags'
import { answersTwice } from '@/lib/changed-reads'
import type {
  GameRecord,
  NewPattern,
  OpeningLine,
  DrillGoal,
  PatternRecord,
} from '@/types/chess'
import Button from '@/components/Button'

/** One row of the list: the write-up and the figures read off it. */
interface Row {
  pattern: PatternRecord
  /** Which description it carries — the mark on the row and the chip that finds it. */
  written: Description
  /** Points under each of the method's four questions, in the table's own order. */
  points: number[]
  times: number
  /** How many questions Internalise can ask about it, whether or not it is left out. */
  questions: number
}

/**
 * What the finder is looking for.
 *
 * All of it lives in the query string, so a narrowed list is a link and Back from a
 * write-up returns to the slice you came from rather than to everything — the
 * dashboard's rule, for the same reason.
 */
interface Find {
  text: string
  /** Tags a row must carry — all of them, which is how two tags narrow a list. */
  tags: string[]
  written: Description | null
  drill: DrillState | null
  internalise: AskState | null
}

type DrillState = DrillGoal | 'off'

const DRILL: Record<DrillState, string> = { win: 'To win', draw: 'To draw', off: 'Not drilled' }
const DRILL_STATES = Object.keys(DRILL) as DrillState[]

/** Asked about in Internalise, or marked to be left out. A pattern with nothing to ask is neither. */
type AskState = 'in' | 'out'

const ASK: Record<AskState, string> = { in: 'Asked about', out: 'Left out' }

/** A pattern can be both: some of its examples to win and others to draw. */
function drillStates({ pattern }: Row): DrillState[] {
  const goals = drillGoals(pattern)
  return goals.length > 0 ? goals : ['off']
}

function askState({ pattern, questions }: Row): AskState | null {
  return pattern.drillOff ? 'out' : questions > 0 ? 'in' : null
}

const WRITTEN: Record<Description, string> = {
  method: 'Questions answered',
  conditions: 'Conditions only',
  nothing: 'Not written up',
}

const NOTHING: Find = { text: '', tags: [], written: null, drill: null, internalise: null }

function readFind(params: ReturnType<typeof useSearchParams>): Find {
  const written = params.get('written')
  const drill = params.get('drill')
  const internalise = params.get('internalise')
  return {
    text: params.get('q') ?? '',
    // a tag is not checked against the vocabulary: one the list no longer offers may
    // still be on write-ups, and dropping it would empty the slice the link was for
    tags: readTags(params.getAll('tag')),
    // an unknown value is dropped rather than passed through, so a hand-typed URL
    // cannot invent a category the list has no way to draw
    written: DESCRIPTIONS.includes(written as Description) ? (written as Description) : null,
    drill: DRILL_STATES.includes(drill as DrillState) ? (drill as DrillState) : null,
    internalise: internalise === 'in' || internalise === 'out' ? internalise : null,
  }
}

function writeFind(find: Find): string {
  const query = new URLSearchParams()
  if (find.text.trim()) query.set('q', find.text.trim())
  for (const tag of find.tags) query.append('tag', tag)
  if (find.written) query.set('written', find.written)
  if (find.drill) query.set('drill', find.drill)
  if (find.internalise) query.set('internalise', find.internalise)
  const text = query.toString()
  return text ? `?${text}` : ''
}

/** Everything a row can be found by: what it is called, what it is filed under, and what it says. */
function haystack(row: Row, vocabulary: StudyTag[]): string {
  return [
    row.pattern.name,
    ...row.pattern.tags.map(tag => studyTagName(tag, vocabulary)),
    ...row.pattern.conditions,
  ]
    .join(' ')
    .toLowerCase()
}

/**
 * Whether a row survives a find, optionally ignoring one axis.
 *
 * The axis is left out when counting what a chip would give you: a chip's count has to
 * be measured with every *other* filter in force but not with its own row, or every
 * chip except the active one reads zero.
 */
function matches(row: Row, find: Find, vocabulary: StudyTag[], ignore?: keyof Find): boolean {
  if (ignore !== 'text' && find.text.trim()) {
    if (!haystack(row, vocabulary).includes(find.text.trim().toLowerCase())) return false
  }
  if (ignore !== 'tags' && !find.tags.every(tag => row.pattern.tags.includes(tag))) return false
  if (ignore !== 'written' && find.written && row.written !== find.written) return false
  if (ignore !== 'drill' && find.drill && !drillStates(row).includes(find.drill)) return false
  if (ignore !== 'internalise' && find.internalise && askState(row) !== find.internalise) return false
  return true
}

/** What is written, in words: which description it carries, how far it got, and its examples. */
function writtenLine({ pattern, written, points }: Row): string {
  const examples = pattern.examples.length
  const answered = ESSENTIALS_SECTIONS.filter((_, at) => points[at] > 0).length
  return [
    written === 'method'
      ? answered === ESSENTIALS_SECTIONS.length
        ? 'All questions answered'
        : `${answered} of ${ESSENTIALS_SECTIONS.length} questions answered`
      : written === 'conditions'
        ? 'Conditions only'
        : 'Not written up yet',
    examples > 0 ? `${examples} example${examples === 1 ? '' : 's'}` : '',
  ]
    .filter(Boolean)
    .join(', ')
}

/** One filter down the side of the list, and a chip on a phone. */
function RailItem({
  on,
  count,
  dot,
  onClick,
  children,
}: {
  on: boolean
  count: number
  dot?: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={count === 0 && !on}
      onClick={onClick}
      className={`flex items-center gap-2 min-h-[30px] max-nav:min-h-[38px] px-2.5 py-1 rounded-control border text-sm text-left transition-colors disabled:opacity-45 ${
        on
          ? 'bg-fill-you border-you text-you'
          : 'border-transparent max-nav:border-line-strong text-ink-2 enabled:hover:text-ink enabled:hover:bg-raised'
      }`}
    >
      {dot && <span aria-hidden="true" className={`w-[7px] h-[7px] shrink-0 rounded-full ${dot}`} />}
      <span className="min-w-0 flex-1">{children}</span>
      <span className={`text-xs ${on ? '' : 'text-ink-3'}`}>{count}</span>
    </button>
  )
}

function RailGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-ink nav:px-2.5">{label}</span>
      <div className="flex nav:flex-col max-nav:flex-wrap gap-0.5 max-nav:gap-2">{children}</div>
    </div>
  )
}

function PatternsBody({ userId }: { userId: string }) {
  const searchParams = useSearchParams()
  const [patterns, setPatterns] = useState<PatternRecord[] | null>(null)
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [games, setGames] = useState<GameRecord[]>([])
  const [vocabulary, setVocabulary] = useState<StudyTag[]>([])
  const [adding, setAdding] = useState(false)
  const [find, setFind] = useState<Find>(() => readFind(searchParams))
  /** Whether the filters are unfolded, which only a phone asks. */
  const [filtering, setFiltering] = useState(false)
  const [busy, setBusy] = useState(false)
  const [mountedAt] = useState(() => Date.now())
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  const search = useMemo(() => writeFind(find), [find])

  useEffect(() => {
    // replaceState rather than a push, so narrowing the list does not fill the history
    window.history.replaceState(null, '', window.location.pathname + search)
  }, [search])

  useEffect(() => {
    let live = true

    const vocabularyRead = answersTwice<StudyTag[]>(fresh => live && setVocabulary(fresh))
    Promise.all([
      getPatterns(userId),
      getOpenings(userId),
      getGames(userId),
      getPatternTags(userId, vocabularyRead),
    ])
      .then(([loadedPatterns, loadedOpenings, loadedGames, loadedTags]) => {
        if (!live) return
        setPatterns(loadedPatterns)
        setOpenings(loadedOpenings)
        setGames(loadedGames)
        vocabularyRead.first(loadedTags)
        setError(null)
      })
      .catch(caught => {
        if (!live) return
        setError(errorText(caught, 'Could not load your patterns.'))
      })

    return () => {
      live = false
    }
  }, [userId, reload])

  async function handleCreate(pattern: NewPattern) {
    setBusy(true)
    try {
      const id = await savePattern(userId, pattern)
      // through the writer and then the reader, so the new row is exactly the row a
      // reload would draw rather than the form's own untrimmed copy of it
      setPatterns(prev => [
        ...(prev ?? []),
        normalizePattern({ ...patternBody(pattern), id } as PatternRecord),
      ])
      setAdding(false)
      setError(null)
    } catch (caught) {
      setError(errorText(caught, 'Could not save that pattern.'))
    } finally {
      setBusy(false)
    }
  }

  /** Shows a change at once, and takes back that field alone if it could not be kept. */
  async function change<K extends 'examples' | 'drillOff'>(
    pattern: PatternRecord,
    field: K,
    next: PatternRecord[K],
    save: () => Promise<void>,
  ) {
    const set = (value: PatternRecord[K]) =>
      setPatterns(prev => prev && prev.map(entry => (entry.id === pattern.id ? { ...entry, [field]: value } : entry)))
    set(next)
    try {
      await save()
      setError(null)
    } catch (caught) {
      set(pattern[field])
      setError(errorText(caught, 'Could not change that pattern.'))
    }
  }

  const rows = useMemo<Row[]>(
    () =>
      (patterns ?? [])
        .map(pattern => ({
          pattern,
          written: describedBy(pattern),
          points: pointsBySection(pattern.essentials),
          times: timesTagged(games, pattern),
          questions: cardsOf(pattern).length,
        }))
        .sort((a, b) => a.pattern.name.localeCompare(b.pattern.name)),
    [patterns, games],
  )

  const shown = useMemo(
    () => rows.filter(row => matches(row, find, vocabulary)),
    [rows, find, vocabulary],
  )

  const sections = useMemo(
    () => sectionsByTag(shown, row => row.pattern.tags, vocabulary),
    [shown, vocabulary],
  )

  /*
   * What a row offers is read off everything you have written, never off the slice in
   * front of you. Measured against the slice, chips appeared and disappeared as you
   * typed in the box — a control that rearranges itself while you are aiming it. What
   * the current slice has none of is disabled instead, which says the same thing and
   * leaves the row where it was.
   */
  const tags = useMemo(
    () => offeredStudyTags((patterns ?? []), vocabulary),
    [patterns, vocabulary],
  )

  /**
   * How many each filter would give you, measured with the other rows in force but not
   * with its own.
   */
  const counts = useMemo(() => {
    const of = (ignore: keyof Find, test: (row: Row) => boolean) =>
      rows.filter(row => matches(row, find, vocabulary, ignore) && test(row)).length

    return {
      // a tag is counted with every tag already picked plus itself, since they combine
      tag: new Map(
        tags.map(tag => [
          tag,
          rows.filter(row =>
            matches(row, { ...find, tags: [...find.tags.filter(entry => entry !== tag), tag] }, vocabulary),
          ).length,
        ]),
      ),
      written: new Map(
        DESCRIPTIONS.map(written => [written, of('written', row => row.written === written)]),
      ),
      drill: new Map(DRILL_STATES.map(state => [state, of('drill', row => drillStates(row).includes(state))])),
      internalise: {
        in: of('internalise', row => askState(row) === 'in'),
        out: of('internalise', row => askState(row) === 'out'),
      },
    }
  }, [rows, find, tags, vocabulary])

  // how much Internalise has waiting, which is what the link says
  // read once at mount: calling the clock in a render is what the purity rule forbids,
  // and a due count that changed mid-render would be a different answer each time
  const internalise = useMemo(() => drillSummary(patterns ?? [], mountedAt), [patterns, mountedAt])
  const swatch = (tag: string) => {
    const color = vocabulary.find(entry => entry.id === tag)?.color
    return color && color !== 'zinc' ? STUDY_TAG_SWATCH[color] : undefined
  }
  const picked = find.tags.length + (find.written ? 1 : 0) + (find.drill ? 1 : 0) + (find.internalise ? 1 : 0)

  if (adding) {
    return (
      <>
        <PageHeader title="New pattern" crumb={{ href: '/patterns', label: 'Patterns' }} />
        {error && <Notice tone="bad">{error}</Notice>}
        <PatternForm
          openings={openings}
          vocabulary={vocabulary}
          busy={busy}
          onSubmit={handleCreate}
          onCancel={() => setAdding(false)}
        />
      </>
    )
  }

  return (
    <Library
      title="Patterns"
      sub="Ideas you want to recognise at the board."
      actions={
        <>
          <Button kind="default" href="/settings?tab=tags&kind=patterns">
            Manage tags
          </Button>
          {internalise.total > 0 && (
            <Button kind="default" href="/patterns/internalise">
              {internalise.due > 0 ? `Internalise, ${internalise.due} due` : 'Internalise'}
            </Button>
          )}
          <Button kind="default" icon="target" href="/patterns/drill">
            Drill
          </Button>
          <Button icon="plus" onClick={() => setAdding(true)}>
            New pattern
          </Button>
        </>
      }
      search={{
        value: find.text,
        onChange: text => setFind(current => ({ ...current, text })),
        placeholder: 'Name, tag or condition',
      }}
      rail={
        <div className="nav:sticky nav:top-6 flex flex-col gap-4 min-w-0">
          <Button
            kind="default"
            icon="sliders"
            className="nav:hidden self-start"
            aria-expanded={filtering}
            onClick={() => setFiltering(now => !now)}
          >
            {picked > 0 ? `Filters, ${picked} on` : 'Filters'}
          </Button>
          <div className={`flex flex-col gap-5 ${filtering ? '' : 'max-nav:hidden'}`}>
            {tags.length > 0 && (
              <RailGroup label="Tags">
                {tags.map(tag => (
                  <RailItem
                    key={tag}
                    on={find.tags.includes(tag)}
                    count={counts.tag.get(tag) ?? 0}
                    dot={swatch(tag)}
                    onClick={() =>
                      setFind(c => ({
                        ...c,
                        tags: c.tags.includes(tag) ? c.tags.filter(entry => entry !== tag) : [...c.tags, tag],
                      }))
                    }
                  >
                    {studyTagName(tag, vocabulary)}
                  </RailItem>
                ))}
              </RailGroup>
            )}
            <RailGroup label="Written up">
              {DESCRIPTIONS.map(written => (
                <RailItem
                  key={written}
                  on={find.written === written}
                  count={counts.written.get(written) ?? 0}
                  onClick={() => setFind(c => ({ ...c, written: c.written === written ? null : written }))}
                >
                  {WRITTEN[written]}
                </RailItem>
              ))}
            </RailGroup>
            <RailGroup label="Drill">
              {DRILL_STATES.map(state => (
                <RailItem
                  key={state}
                  on={find.drill === state}
                  count={counts.drill.get(state) ?? 0}
                  onClick={() => setFind(c => ({ ...c, drill: c.drill === state ? null : state }))}
                >
                  {DRILL[state]}
                </RailItem>
              ))}
            </RailGroup>
            <RailGroup label="Internalise">
              {(['in', 'out'] as const).map(state => (
                <RailItem
                  key={state}
                  on={find.internalise === state}
                  count={counts.internalise[state]}
                  onClick={() => setFind(c => ({ ...c, internalise: c.internalise === state ? null : state }))}
                >
                  {ASK[state]}
                </RailItem>
              ))}
            </RailGroup>
            {picked > 0 && (
              <Button kind="quiet" size="sm" className="self-start" onClick={() => setFind(c => ({ ...NOTHING, text: c.text }))}>
                Clear filters
              </Button>
            )}
          </div>
        </div>
      }
      error={error}
      onRetry={() => setReload(n => n + 1)}
      loading={patterns === null}
      count={rows.length}
      shown={shown.length}
      onClear={() => setFind(NOTHING)}
      empty={{ title: 'No patterns yet', text: 'Start with the idea you keep missing.' }}
    >
      <div className="flex flex-col gap-7 min-w-0">
        {sections.map(({ tag, items }) => (
          <section key={tag} className="flex flex-col gap-2.5">
            <h2 className="flex items-center gap-2 text-md font-semibold text-ink">
              {swatch(tag) && <span aria-hidden="true" className={`w-2 h-2 rounded-full ${swatch(tag)}`} />}
              {tag ? studyTagName(tag, vocabulary) : 'No tag'}
              <span className="text-sm font-normal text-ink-3">{items.length}</span>
            </h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {items.map(row => {
                const { id, name, examples, drillOff } = row.pattern
                const goals = drillGoals(row.pattern)
                const every = new Set(examples.map(line => line.drill)).size > 1 ? 'mixed' : examples[0]?.drill
                return (
                  <div key={id} className="bg-surface border border-line rounded-card overflow-hidden grid items-stretch">
                    <ListRow
                      href={`/patterns/${id}`}
                      title={name}
                      // the heading already says the first one
                      tags={
                        <>
                          <TagPills tags={row.pattern.tags.filter(entry => entry !== tag)} vocabulary={vocabulary} />
                          {goals.length > 0 && (
                            <Tag tone="you">
                              {goals.length > 1 ? 'Win and draw drill' : goals[0] === 'win' ? 'Win drill' : 'Draw drill'}
                            </Tag>
                          )}
                        </>
                      }
                      sub={writtenLine(row)}
                    >
                      {row.times > 0 && (
                        <span className="text-sm whitespace-nowrap">
                          Flagged {row.times} time{row.times === 1 ? '' : 's'}
                        </span>
                      )}
                      <Menu icon="target" label={`Drill ${name}`} value={drillStates(row).map(state => DRILL[state]).join(', ')} set={goals.length > 0}>
                        {() => (
                          <div className="flex flex-col gap-4">
                            {examples.length > 0 ? (
                              <DrillGoalRow
                                label={examples.length > 1 ? `Drill all ${examples.length} examples` : 'Drill its example'}
                                value={every}
                                onChange={goal =>
                                  change(row.pattern, 'examples', withDrillGoal(examples, 'all', goal), () =>
                                    setExampleDrill(userId, id, 'all', goal),
                                  )
                                }
                              />
                            ) : (
                              <p className="text-sm">Add an example, and it can be drilled against Stockfish.</p>
                            )}
                            {(row.questions > 0 || drillOff) && (
                              <InternaliseRow
                                off={Boolean(drillOff)}
                                onChange={off =>
                                  change(row.pattern, 'drillOff', off ? true : undefined, () =>
                                    setPatternDrillOff(userId, id, off),
                                  )
                                }
                              />
                            )}
                          </div>
                        )}
                      </Menu>
                    </ListRow>
                  </div>
                )
              })}
            </div>
          </section>
        ))}
      </div>
    </Library>
  )
}

export default function PatternsPage() {
  return (
    <PageShell title="Patterns" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={8} />}>
          <PatternsBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
