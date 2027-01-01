'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import PageShell, { errorText } from '@/components/PageShell'
import { cardsOf } from '@/lib/internalise'
import PatternForm from '@/components/PatternForm'
import InternaliseRow from '@/components/InternaliseRow'
import { Rail, RailGroup, RailItem, TagRail, TagSections } from '@/components/TagRail'
import TagPills from '@/components/TagPills'
import Menu from '@/components/ui/Menu'
import Library, { ListRow } from '@/components/ui/Library'
import PageHeader from '@/components/ui/PageHeader'
import { Notice, Skeleton } from '@/components/ui/States'
import Tag from '@/components/ui/Tag'
import {
  getDrills,
  getGames,
  getOpenings,
  getPatternTags,
  getPatterns,
  savePattern,
  saveTagOrder,
  setPatternDrillOff,
} from '@/lib/firestore'
import {
  DESCRIPTIONS,
  ESSENTIALS_SECTIONS,
  describedBy,
  normalizePattern,
  patternBody,
  pointsBySection,
  timesTagged,
} from '@/lib/pattern'
import type { Description } from '@/lib/pattern'
import {
  offeredStudyTags,
  readTags,
  studyTagName,
  type StudyTag,
} from '@/lib/study-tags'
import { answersTwice } from '@/lib/changed-reads'
import { exampleDrillIds } from '@/lib/drill-position'
import type {
  DrillPosition,
  GameRecord,
  NewPattern,
  OpeningLine,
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
  /** Examples that can be played out, and how many of them are among the drills. */
  drillable: number
  drilled: number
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
  internalise: AskState | null
}

/** Asked about in Internalise, or marked to be left out. A pattern with nothing to ask is neither. */
type AskState = 'in' | 'out'

const ASK: Record<AskState, string> = { in: 'Asked about', out: 'Left out' }

function askState({ pattern, questions }: Row): AskState | null {
  return pattern.drillOff ? 'out' : questions > 0 ? 'in' : null
}

const WRITTEN: Record<Description, string> = {
  method: 'Questions answered',
  conditions: 'Conditions only',
  nothing: 'Not written up',
}

const NOTHING: Find = { text: '', tags: [], written: null, internalise: null }

function readFind(params: ReturnType<typeof useSearchParams>): Find {
  const written = params.get('written')
  const internalise = params.get('internalise')
  return {
    text: params.get('q') ?? '',
    // a tag is not checked against the vocabulary: one the list no longer offers may
    // still be on write-ups, and dropping it would empty the slice the link was for
    tags: readTags(params.getAll('tag')),
    // an unknown value is dropped rather than passed through, so a hand-typed URL
    // cannot invent a category the list has no way to draw
    written: DESCRIPTIONS.includes(written as Description) ? (written as Description) : null,
    internalise: internalise === 'in' || internalise === 'out' ? internalise : null,
  }
}

function writeFind(find: Find): string {
  const query = new URLSearchParams()
  if (find.text.trim()) query.set('q', find.text.trim())
  for (const tag of find.tags) query.append('tag', tag)
  if (find.written) query.set('written', find.written)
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
  if (ignore !== 'internalise' && find.internalise && askState(row) !== find.internalise) return false
  return true
}

/** What is written, in words: which description it carries, how far it got, and its examples. */
function writtenLine({ pattern, written, points, times }: Row): string {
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
    times > 0 ? `flagged ${times} time${times === 1 ? '' : 's'}` : '',
  ]
    .filter(Boolean)
    .join(', ')
}

function PatternsBody({ userId }: { userId: string }) {
  const searchParams = useSearchParams()
  const [patterns, setPatterns] = useState<PatternRecord[] | null>(null)
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [games, setGames] = useState<GameRecord[]>([])
  const [drills, setDrills] = useState<DrillPosition[]>([])
  const [vocabulary, setVocabulary] = useState<StudyTag[]>([])
  const [adding, setAdding] = useState(false)
  const [find, setFind] = useState<Find>(() => readFind(searchParams))
  const [busy, setBusy] = useState(false)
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
    const drillsRead = answersTwice<DrillPosition[]>(fresh => live && setDrills(fresh))
    Promise.all([
      getPatterns(userId),
      getOpenings(userId),
      getGames(userId),
      getPatternTags(userId, vocabularyRead),
      getDrills(userId, drillsRead),
    ])
      .then(([loadedPatterns, loadedOpenings, loadedGames, loadedTags, loadedDrills]) => {
        if (!live) return
        setPatterns(loadedPatterns)
        setOpenings(loadedOpenings)
        setGames(loadedGames)
        vocabularyRead.first(loadedTags)
        drillsRead.first(loadedDrills)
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
  async function leaveOut(pattern: PatternRecord, off: boolean) {
    const set = (drillOff: PatternRecord['drillOff']) =>
      setPatterns(prev => prev && prev.map(entry => (entry.id === pattern.id ? { ...entry, drillOff } : entry)))
    set(off ? true : undefined)
    try {
      await setPatternDrillOff(userId, pattern.id, off)
      setError(null)
    } catch (caught) {
      set(pattern.drillOff)
      setError(errorText(caught, 'Could not change that pattern.'))
    }
  }

  /** Shows the new order at once, and takes it back if it could not be kept. */
  async function arrange(next: StudyTag[]) {
    setVocabulary(next)
    try {
      await saveTagOrder(userId, 'patterns', next)
      setError(null)
    } catch (caught) {
      setVocabulary(vocabulary)
      setError(errorText(caught, 'Could not save that order.'))
    }
  }

  const rows = useMemo<Row[]>(
    () => {
      const inDrills = new Set(drills.map(drill => drill.id))
      return (patterns ?? [])
        .map(pattern => {
          const ids = exampleDrillIds(pattern)
          return {
            pattern,
            drillable: ids.length,
            drilled: ids.filter(id => inDrills.has(id)).length,
            written: describedBy(pattern),
            points: pointsBySection(pattern.essentials),
            times: timesTagged(games, pattern),
            questions: cardsOf(pattern).length,
          }
        })
        .sort((a, b) => a.pattern.name.localeCompare(b.pattern.name))
    },
    [patterns, games, drills],
  )

  const shown = useMemo(
    () => rows.filter(row => matches(row, find, vocabulary)),
    [rows, find, vocabulary],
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
      internalise: {
        in: of('internalise', row => askState(row) === 'in'),
        out: of('internalise', row => askState(row) === 'out'),
      },
    }
  }, [rows, find, tags, vocabulary])

  const picked = find.tags.length + (find.written ? 1 : 0) + (find.internalise ? 1 : 0)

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
          <Button kind="default" icon="target" href="/learn?drill=internalise">
            Internalise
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
        <Rail picked={picked} onClear={() => setFind(c => ({ ...NOTHING, text: c.text }))}>
          <TagRail
            tags={tags}
            vocabulary={vocabulary}
            picked={find.tags}
            counts={counts.tag}
            onPick={tag =>
              setFind(c => ({
                ...c,
                tags: c.tags.includes(tag) ? c.tags.filter(entry => entry !== tag) : [...c.tags, tag],
              }))
            }
            onArrange={arrange}
          />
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
        </Rail>
      }
      error={error}
      onRetry={() => setReload(n => n + 1)}
      loading={patterns === null}
      count={rows.length}
      shown={shown.length}
      onClear={() => setFind(NOTHING)}
      empty={{ title: 'No patterns yet', text: 'Start with the idea you keep missing.' }}
    >
      <TagSections items={shown} tagsOf={row => row.pattern.tags} vocabulary={vocabulary}>
        {(row, others) => {
          const { id, name, drillOff } = row.pattern
          const ask = askState(row)
          return (
            <div key={id} className="bg-surface border border-line rounded-card overflow-hidden grid items-stretch">
              <ListRow
                href={`/patterns/${id}`}
                title={name}
                tags={
                  row.drillable > 0 && (
                    <Tag
                      tone={row.drilled > 0 ? 'you' : 'neutral'}
                      icon={row.drilled === row.drillable ? 'check' : undefined}
                      title={`${row.drilled} of ${row.drillable} examples are in your drills`}
                    >
                      {row.drilled}/{row.drillable} in drills
                    </Tag>
                  )
                }
                sub={
                  <>
                    {writtenLine(row)}
                    {/* the heading already says the first one */}
                    {others.length > 0 && (
                      <span className="flex gap-1.5 flex-wrap mt-1.5">
                        <TagPills tags={others} vocabulary={vocabulary} />
                      </span>
                    )}
                  </>
                }
              >
                <Menu
                  compact
                  label={`Internalise ${name}`}
                  value={ask ? ASK[ask] : 'No questions'}
                  set={ask === 'out'}
                >
                  {() => (
                    <div className="flex flex-col gap-4">
                      {ask ? (
                        <InternaliseRow
                          off={Boolean(drillOff)}
                          onChange={off => leaveOut(row.pattern, off)}
                        />
                      ) : (
                        <p className="text-sm">Answer its questions or add boundaries, and Internalise can ask about it.</p>
                      )}
                    </div>
                  )}
                </Menu>
              </ListRow>
            </div>
          )
        }}
      </TagSections>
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
