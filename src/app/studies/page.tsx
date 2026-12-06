'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import Chip from '@/components/Chip'
import ColorDot from '@/components/ColorDot'
import { FilterGrid, FilterRow } from '@/components/FilterPanel'
import PageShell, { LoadError, Spinner, errorText } from '@/components/PageShell'
import Panel from '@/components/Section'
import { getStudies, getStudyTags, saveStudyRecord } from '@/lib/firestore'
import { sectionCount } from '@/lib/study-sections'
import {
  offeredStudyTags,
  orderedStudyTags,
  studyTagName,
  studyTagPill,
  type StudyTag,
} from '@/lib/study-tags'
import {
  NO_STUDY_FILTERS,
  STUDY_KINDS,
  STUDY_KIND_BADGE,
  STUDY_KIND_LABEL,
  matchesStudy,
  newStudy,
  normalizeStudyRecord,
  readStudyKind,
  readTags,
  sortStudies,
  sortStudiesByName,
  studyFiltersActive,
  studyRecordBody,
  studySize,
  type StudyFilters,
} from '@/lib/studies'
import type { StudyRecord } from '@/types/chess'

const INPUT =
  'bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-600 placeholder:text-zinc-600'

/**
 * Which list is showing.
 *
 * The studies written against the fixed ten panels are kept rather than migrated: that
 * page is what they were written for, and their prose, boards and links already sit in
 * its panels. So they are a tab of their own and the new ones are built from the top —
 * two generations of one thing, side by side, rather than a conversion nobody asked for.
 */
type Tab = 'sections' | 'legacy'

/**
 * The finder's state, in the query string like the dashboard's.
 *
 * So a narrowed list is a link, and Back from a study returns to the slice you came from.
 * An unknown kind is dropped on read rather than passed through, so a hand-typed URL
 * cannot invent a category. A tag is not checked against the vocabulary: it is an id, and
 * one the list no longer offers may still be on studies — dropping it would empty the
 * slice the link was written for rather than narrow it.
 */
function readFilters(params: URLSearchParams | ReturnType<typeof useSearchParams>): StudyFilters {
  return {
    search: params.get('q') ?? '',
    kind: readStudyKind(params.get('kind')),
    tags: readTags(params.getAll('tag')),
  }
}

function writeFilters(filters: StudyFilters, tab: Tab): string {
  const params = new URLSearchParams()
  if (filters.search.trim().length > 0) params.set('q', filters.search.trim())
  if (filters.kind) params.set('kind', filters.kind)
  for (const tag of filters.tags) params.append('tag', tag)
  if (tab === 'legacy') params.set('tab', 'legacy')
  const query = params.toString()
  return query.length > 0 ? `?${query}` : ''
}

/** What a legacy row reports under the name: only the parts that have anything in them. */
function sizeLine(study: StudyRecord): string {
  const size = studySize(study)
  return (
    [
      size.ideas > 0 ? `${size.ideas} idea${size.ideas === 1 ? '' : 's'}` : '',
      size.boards > 0 ? `${size.boards} board${size.boards === 1 ? '' : 's'}` : '',
      size.patterns > 0 ? `${size.patterns} pattern${size.patterns === 1 ? '' : 's'}` : '',
      size.games > 0 ? `${size.games} game${size.games === 1 ? '' : 's'}` : '',
      size.studies > 0 ? `${size.studies} linked` : '',
    ]
      .filter(part => part.length > 0)
      .join(' · ') || 'nothing written yet'
  )
}

/**
 * What a composed row reports: how many sections, and how many have anything in them.
 *
 * The second half is the one worth reading — a study of eight sections with two filled is
 * a study you have started, and that is the state the fixed list could not report at all,
 * because an empty panel looked exactly like a panel you had decided against.
 */
function sectionLine(study: StudyRecord): string {
  const total = study.sections.length
  if (total === 0) return 'no sections yet'
  const filled = study.sections.filter(section => sectionCount(section) > 0).length
  return `${total} section${total === 1 ? '' : 's'}${filled < total ? ` · ${filled} written` : ''}`
}

function StudiesBody({ userId }: { userId: string }) {
  const searchParams = useSearchParams()
  const [studies, setStudies] = useState<StudyRecord[] | null>(null)
  /** The words a study can be filed under, which is what the Tags row is drawn from. */
  const [vocabulary, setVocabulary] = useState<StudyTag[]>([])
  const [tab, setTab] = useState<Tab>(() =>
    searchParams.get('tab') === 'legacy' ? 'legacy' : 'sections',
  )
  const [filters, setFilters] = useState<StudyFilters>(() => readFilters(searchParams))
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  const search = useMemo(() => writeFilters(filters, tab), [filters, tab])

  useEffect(() => {
    // replaceState rather than a push, so narrowing the list does not fill the history
    window.history.replaceState(null, '', window.location.pathname + search)
  }, [search])

  useEffect(() => {
    let live = true

    // the device's copy first, the server's behind it — see `readLive`
    Promise.all([
      getStudies(userId, { onFresh: fresh => live && setStudies(fresh) }),
      getStudyTags(userId, { onFresh: fresh => live && setVocabulary(fresh) }),
    ])
      .then(([loaded, tags]) => {
        if (!live) return
        setStudies(loaded)
        setVocabulary(tags)
        setError(null)
      })
      .catch(caught => {
        if (!live) return
        setError(errorText(caught, 'Could not load your studies.'))
      })

    return () => {
      live = false
    }
  }, [userId, reload])

  /**
   * A study with nothing in it but a name and a line saying what it is for.
   *
   * No kind to pick and no side: those were four values and three chosen before anything
   * had been written, and what replaced them is the tags — which can be added later, from
   * the study itself, once you know what it turned out to be. The sections are added
   * there too, so creating one is two fields and a press.
   */
  async function create() {
    if (name.trim().length === 0) return

    setBusy(true)
    setError(null)
    const body = newStudy({
      name,
      description,
      // stamped on the press rather than in a render, which the purity rule forbids
      createdAt: Date.now(),
    })

    try {
      const id = await saveStudyRecord(userId, body)
      // through the writer and then the reader, so the new row is exactly the row a
      // reload would draw rather than the form's own untrimmed copy of it
      setStudies(current => [
        ...(current ?? []),
        normalizeStudyRecord({ ...studyRecordBody(body), id } as StudyRecord),
      ])
      setName('')
      setDescription('')
      setAdding(false)
      setTab('sections')
    } catch (caught) {
      setError(errorText(caught, 'Could not save that study.'))
    } finally {
      setBusy(false)
    }
  }

  const composed = useMemo(
    () => sortStudiesByName((studies ?? []).filter(study => study.format === 'sections')),
    [studies],
  )
  const legacy = useMemo(
    () => sortStudies((studies ?? []).filter(study => study.format === 'fixed')),
    [studies],
  )

  const rows = tab === 'sections' ? composed : legacy
  const shown = useMemo(() => rows.filter(study => matchesStudy(study, filters)), [rows, filters])

  /*
   * What the rows offer is read off every study of this tab, never off the slice in front
   * of you — a control that rearranges itself while you are aiming it is the opposite of
   * one you can press twice without looking. What the slice has none of is disabled
   * instead, and the count is the tooltip rather than a digit on every chip.
   */
  const tags = useMemo(() => offeredStudyTags(composed, vocabulary), [composed, vocabulary])

  const tagCounts = useMemo(
    () =>
      new Map(
        tags.map(tag => [
          tag,
          rows.filter(study =>
            matchesStudy(study, {
              ...filters,
              tags: [...filters.tags.filter(entry => entry !== tag), tag],
            }),
          ).length,
        ]),
      ),
    [tags, rows, filters],
  )

  const kinds = useMemo(() => {
    const present = new Set(legacy.map(study => study.kind))
    return STUDY_KINDS.filter(entry => present.has(entry))
  }, [legacy])

  const kindCounts = useMemo(
    () =>
      new Map(
        kinds.map(entry => [
          entry,
          legacy.filter(
            study => matchesStudy(study, { ...filters, kind: null }) && study.kind === entry,
          ).length,
        ]),
      ),
    [kinds, legacy, filters],
  )

  if (error && studies === null) {
    return <LoadError message={error} onRetry={() => setReload(count => count + 1)} />
  }

  const narrowed = studyFiltersActive(filters) > 0

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <p className="text-sm text-zinc-500 max-w-xl">
          What you know, written up once and pointed at from everywhere else. A study is a
          name and the sections you give it, so it holds what it is actually about — and a
          section improved once is improved on every study carrying it.
        </p>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href="/studies/tags"
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-800 text-zinc-400 hover:text-zinc-100 hover:border-zinc-600 transition-colors"
          >
            Tags
          </Link>
          <Link
            href="/studies/templates"
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-800 text-zinc-400 hover:text-zinc-100 hover:border-zinc-600 transition-colors"
          >
            Section templates
          </Link>
          {!adding && (
            <button
              onClick={() => setAdding(true)}
              className="px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors"
            >
              New study
            </button>
          )}
        </div>
      </div>

      {adding && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col gap-4">
          <input
            value={name}
            onChange={event => setName(event.target.value)}
            placeholder="Panov Attack, Isolated queen’s pawn, Rook and pawn"
            className={INPUT}
          />

          <textarea
            value={description}
            onChange={event => setDescription(event.target.value)}
            rows={2}
            placeholder="What this study is for, in one line"
            className={`${INPUT} resize-y`}
          />

          <p className="text-xs text-zinc-600">
            It starts blank. The tags and the sections are added on the study itself, once
            you know what it turned out to be.
          </p>

          {error && <p className="text-xs text-red-400">{error}</p>}

          <div className="flex items-center gap-3">
            <button
              onClick={create}
              disabled={busy || name.trim().length === 0}
              className="px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors disabled:opacity-40"
            >
              {busy ? 'Saving…' : 'Create study'}
            </button>
            <button
              onClick={() => setAdding(false)}
              className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && studies !== null && !adding && <p className="text-xs text-red-400">{error}</p>}

      {studies === null ? (
        <div className="py-16 flex justify-center">
          <Spinner size="w-6 h-6" />
        </div>
      ) : (
        <>
          {/*
            The two generations, side by side. The tab only appears once there is
            something in the other one: a tab that is always empty is a tab you stop
            reading, and on a new account the legacy list never fills.
          */}
          {legacy.length > 0 && (
            <div className="flex items-center gap-1.5">
              <Chip active={tab === 'sections'} onClick={() => setTab('sections')}>
                Studies ({composed.length})
              </Chip>
              <Chip
                active={tab === 'legacy'}
                onClick={() => setTab('legacy')}
                title="Studies written against the fixed panels, kept as they were"
              >
                Legacy ({legacy.length})
              </Chip>
            </div>
          )}

          {rows.length === 0 ? (
            <p className="py-12 text-center text-sm text-zinc-500">
              {tab === 'sections'
                ? 'Nothing yet — start with the opening you play most, or the structure it reaches.'
                : 'Nothing was written against the old panels.'}
            </p>
          ) : (
            <>
              <Panel
                id="studies-filters"
                title="Filters"
                meta={
                  `${shown.length === rows.length ? rows.length : `${shown.length} of ${rows.length}`}` +
                  ` stud${rows.length === 1 ? 'y' : 'ies'}` +
                  (narrowed ? ' · narrowed' : '')
                }
                actions={
                  narrowed && (
                    <button
                      onClick={() => setFilters(NO_STUDY_FILTERS)}
                      className="text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
                    >
                      Reset
                    </button>
                  )
                }
              >
                <FilterGrid>
                  <FilterRow label="Find">
                    <input
                      value={filters.search}
                      onChange={event =>
                        setFilters(current => ({ ...current, search: event.target.value }))
                      }
                      placeholder="Name, what it is for, or a tag"
                      className="w-full sm:max-w-sm bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-sm text-zinc-100 outline-none focus:border-zinc-600 placeholder:text-zinc-600"
                    />
                  </FilterRow>

                  {/*
                    Tags on the composed list, kinds on the legacy one: they are the same
                    question asked by two generations, and offering both would be two
                    answers to what a study is filed under.
                  */}
                  {tab === 'sections'
                    ? tags.length > 0 && (
                        <FilterRow
                          label="Tags"
                          title="All of them, not any: two tags is how a list is narrowed."
                        >
                          {tags.map(tag => (
                            <Chip
                              key={tag}
                              active={filters.tags.includes(tag)}
                              disabled={
                                !filters.tags.includes(tag) && (tagCounts.get(tag) ?? 0) === 0
                              }
                              onClick={() =>
                                setFilters(current => ({
                                  ...current,
                                  tags: current.tags.includes(tag)
                                    ? current.tags.filter(entry => entry !== tag)
                                    : [...current.tags, tag],
                                }))
                              }
                              title={`${tagCounts.get(tag) ?? 0} of them`}
                            >
                              {studyTagName(tag, vocabulary)}
                            </Chip>
                          ))}
                        </FilterRow>
                      )
                    : kinds.length > 0 && (
                        <FilterRow label="Kind">
                          <Chip
                            active={filters.kind === null}
                            onClick={() => setFilters(current => ({ ...current, kind: null }))}
                          >
                            any
                          </Chip>
                          {kinds.map(entry => (
                            <Chip
                              key={entry}
                              active={filters.kind === entry}
                              disabled={
                                filters.kind !== entry && (kindCounts.get(entry) ?? 0) === 0
                              }
                              onClick={() =>
                                setFilters(current => ({
                                  ...current,
                                  kind: current.kind === entry ? null : entry,
                                }))
                              }
                              title={`${kindCounts.get(entry) ?? 0} of them`}
                            >
                              {STUDY_KIND_LABEL[entry]}
                            </Chip>
                          ))}
                        </FilterRow>
                      )}
                </FilterGrid>
              </Panel>

              {shown.length === 0 ? (
                <p className="py-10 text-center text-sm text-zinc-500">
                  Nothing matches that.{' '}
                  <button
                    onClick={() => setFilters(NO_STUDY_FILTERS)}
                    className="text-zinc-300 underline hover:text-zinc-100"
                  >
                    Clear the finder
                  </button>
                  .
                </p>
              ) : (
                <div className="border border-zinc-800 rounded-xl overflow-hidden divide-y divide-zinc-800">
                  {shown.map(study => (
                    <Link
                      key={study.id}
                      href={`/studies/${study.id}`}
                      className="flex items-center gap-3 px-4 py-3 bg-zinc-900 hover:bg-zinc-800 transition-colors"
                    >
                      <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          {study.format === 'fixed' && <ColorDot color={study.color} />}
                          <span className="text-sm font-medium text-zinc-100">{study.name}</span>
                          {study.format === 'fixed' ? (
                            <span
                              className={`text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded border ${
                                STUDY_KIND_BADGE[study.kind]
                              }`}
                            >
                              {STUDY_KIND_LABEL[study.kind]}
                            </span>
                          ) : (
                            orderedStudyTags(study.tags, vocabulary).map(tag => (
                              <span
                                key={tag}
                                className={`text-[11px] px-2 py-0.5 rounded-full border ${studyTagPill(tag, vocabulary)}`}
                              >
                                {studyTagName(tag, vocabulary)}
                              </span>
                            ))
                          )}
                        </div>
                        {study.description.length > 0 && (
                          <span className="text-xs text-zinc-500 truncate">
                            {study.description}
                          </span>
                        )}
                      </div>

                      <span className="shrink-0 text-xs text-zinc-600 text-right">
                        {study.format === 'sections' ? sectionLine(study) : sizeLine(study)}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}

export default function StudiesPage() {
  return (
    <PageShell title="Studies" wide>
      {user => (
        <Suspense
          fallback={
            <div className="py-16 flex justify-center">
              <Spinner size="w-6 h-6" />
            </div>
          }
        >
          <StudiesBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
