'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import PageShell, { errorText } from '@/components/PageShell'
import { drillSummary } from '@/lib/pattern-drill'
import Chip from '@/components/Chip'
import PatternForm from '@/components/PatternForm'
import TagPills from '@/components/TagPills'
import Library, { List, ListRow } from '@/components/ui/Library'
import PageHeader from '@/components/ui/PageHeader'
import { Notice, Skeleton } from '@/components/ui/States'
import { getGames, getOpenings, getPatternTags, getPatterns, savePattern } from '@/lib/firestore'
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
import type {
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
}

/**
 * What the finder is looking for.
 *
 * All four live in the query string, so a narrowed list is a link and Back from a
 * write-up returns to the slice you came from rather than to everything — the
 * dashboard's rule, for the same reason.
 */
interface Find {
  text: string
  /** Tags a row must carry — all of them, which is how two tags narrow a list. */
  tags: string[]
  written: Description | null
}

const WRITTEN: Record<Description, string> = {
  method: 'Questions answered',
  conditions: 'Conditions only',
  nothing: 'Not written up',
}

const NOTHING: Find = { text: '', tags: [], written: null }

function readFind(params: ReturnType<typeof useSearchParams>): Find {
  const written = params.get('written')
  return {
    text: params.get('q') ?? '',
    // a tag is not checked against the vocabulary: one the list no longer offers may
    // still be on write-ups, and dropping it would empty the slice the link was for
    tags: readTags(params.getAll('tag')),
    // an unknown value is dropped rather than passed through, so a hand-typed URL
    // cannot invent a category the list has no way to draw
    written: DESCRIPTIONS.includes(written as Description) ? (written as Description) : null,
  }
}

function writeFind(find: Find): string {
  const query = new URLSearchParams()
  if (find.text.trim()) query.set('q', find.text.trim())
  for (const tag of find.tags) query.append('tag', tag)
  if (find.written) query.set('written', find.written)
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

function PatternsBody({ userId }: { userId: string }) {
  const searchParams = useSearchParams()
  const [patterns, setPatterns] = useState<PatternRecord[] | null>(null)
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [games, setGames] = useState<GameRecord[]>([])
  const [vocabulary, setVocabulary] = useState<StudyTag[]>([])
  const [adding, setAdding] = useState(false)
  const [find, setFind] = useState<Find>(() => readFind(searchParams))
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

  const rows = useMemo<Row[]>(
    () =>
      (patterns ?? [])
        .map(pattern => ({
          pattern,
          written: describedBy(pattern),
          points: pointsBySection(pattern.essentials),
          times: timesTagged(games, pattern),
        }))
        .sort((a, b) => a.pattern.name.localeCompare(b.pattern.name)),
    [patterns, games],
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
   * How many each chip would give you, measured with the other rows in force but not
   * with its own.
   *
   * They are not drawn: a number on every chip is a column of digits to look past, and
   * on a row of three it mostly repeats what the list underneath already says. What
   * they decide is which chips have nothing behind them, and what the tooltip answers
   * when you want the figure anyway.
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
    }
  }, [rows, find, tags, vocabulary])

  // how much the boundary drill has waiting, which is what the link says
  // read once at mount: calling the clock in a render is what the purity rule forbids,
  // and a due count that changed mid-render would be a different answer each time
  const drill = drillSummary(patterns ?? [], mountedAt)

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
          {drill.total > 0 && (
            <Button kind="default" href="/patterns/drill">
              {drill.due > 0 ? `Drill ${drill.due} due` : 'Drill'}
            </Button>
          )}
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
      filters={
        <>
          {tags.map(tag => (
            <Chip
              key={tag}
              active={find.tags.includes(tag)}
              disabled={!find.tags.includes(tag) && (counts.tag.get(tag) ?? 0) === 0}
              count={counts.tag.get(tag) ?? 0}
              onClick={() =>
                setFind(c => ({
                  ...c,
                  tags: c.tags.includes(tag) ? c.tags.filter(entry => entry !== tag) : [...c.tags, tag],
                }))
              }
            >
              {studyTagName(tag, vocabulary)}
            </Chip>
          ))}
          {DESCRIPTIONS.map(written => (
            <Chip
              key={written}
              active={find.written === written}
              disabled={find.written !== written && (counts.written.get(written) ?? 0) === 0}
              count={counts.written.get(written) ?? 0}
              onClick={() => setFind(c => ({ ...c, written: c.written === written ? null : written }))}
            >
              {WRITTEN[written]}
            </Chip>
          ))}
        </>
      }
      error={error}
      onRetry={() => setReload(n => n + 1)}
      loading={patterns === null}
      count={rows.length}
      shown={shown.length}
      onClear={() => setFind(NOTHING)}
      empty={{ title: 'No patterns yet', text: 'Start with the idea you keep missing.' }}
    >
      <List>
        {shown.map(row => (
          <ListRow
            key={row.pattern.id}
            href={`/patterns/${row.pattern.id}`}
            title={row.pattern.name}
            tags={<TagPills tags={row.pattern.tags} vocabulary={vocabulary} />}
            sub={writtenLine(row)}
          >
            {row.times > 0 && (
              <span className="text-sm whitespace-nowrap">
                Flagged {row.times} time{row.times === 1 ? '' : 's'}
              </span>
            )}
          </ListRow>
        ))}
      </List>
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
