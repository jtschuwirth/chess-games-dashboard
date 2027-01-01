'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Chip from '@/components/Chip'
import ColorDot from '@/components/ColorDot'
import FormDialog from '@/components/FormDialog'
import { Field } from '@/components/Label'
import PageShell, { errorText } from '@/components/PageShell'
import { Rail, TagRail, TagSections } from '@/components/TagRail'
import TagPills from '@/components/TagPills'
import Library, { List, ListRow } from '@/components/ui/Library'
import { Skeleton } from '@/components/ui/States'
import Tabs from '@/components/ui/Tabs'
import Tag from '@/components/ui/Tag'
import { getStudies, getStudyTags, saveStudyRecord, saveTagOrder } from '@/lib/firestore'
import { sectionCount } from '@/lib/study-sections'
import {
  offeredStudyTags,
  type StudyTag,
} from '@/lib/study-tags'
import {
  NO_STUDY_FILTERS,
  STUDY_KINDS,
  STUDY_KIND_LABEL,
  matchesStudy,
  newStudy,
  normalizeStudyRecord,
  readStudyKind,
  readTags,
  sortStudies,
  sortStudiesByName,
  studyRecordBody,
  studySize,
  type StudyFilters,
} from '@/lib/studies'
import { answersTwice } from '@/lib/changed-reads'
import type { StudyRecord } from '@/types/chess'
import { INPUT } from '@/components/ui'
import Button from '@/components/Button'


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
      .join(', ') || 'Nothing written yet'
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
  if (total === 0) return 'No sections yet'
  const filled = study.sections.filter(section => sectionCount(section) > 0).length
  return `${total} section${total === 1 ? '' : 's'}${filled < total ? `, ${filled} written` : ''}`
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

    const studiesRead = answersTwice<StudyRecord[]>(fresh => live && setStudies(fresh))
    const vocabularyRead = answersTwice<StudyTag[]>(fresh => live && setVocabulary(fresh))
    // the device's copy first, the server's behind it — see `readLive`
    Promise.all([
      getStudies(userId, studiesRead),
      getStudyTags(userId, vocabularyRead),
    ])
      .then(([loaded, tags]) => {
        if (!live) return
        studiesRead.first(loaded)
        vocabularyRead.first(tags)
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

  /** Shows the new order at once, and takes it back if it could not be kept. */
  async function arrange(next: StudyTag[]) {
    setVocabulary(next)
    try {
      await saveTagOrder(userId, 'studies', next)
      setError(null)
    } catch (caught) {
      setVocabulary(vocabulary)
      setError(errorText(caught, 'Could not save that order.'))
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

  const toggleTag = (tag: string) =>
    setFilters(current => ({
      ...current,
      tags: current.tags.includes(tag) ? current.tags.filter(entry => entry !== tag) : [...current.tags, tag],
    }))

  return (
    <Library
      title="Studies"
      sub="What you know, written once and linked from everywhere else."
      actions={
        <>
          <Button kind="default" href="/settings?tab=tags&kind=studies">
            Manage tags
          </Button>
          <Button kind="default" href="/studies/templates">
            Edit sections
          </Button>
          <Button icon="plus" onClick={() => setAdding(true)}>
            New study
          </Button>
        </>
      }
      search={{
        value: filters.search,
        onChange: text => setFilters(current => ({ ...current, search: text })),
        placeholder: 'Name, purpose or tag',
      }}
      // tags down the side of the composed list, kinds over the older one
      rail={
        tab === 'sections' &&
        tags.length > 0 && (
          <Rail
            picked={filters.tags.length}
            onClear={() => setFilters(current => ({ ...current, tags: [] }))}
          >
            <TagRail
              tags={tags}
              vocabulary={vocabulary}
              picked={filters.tags}
              counts={tagCounts}
              onPick={toggleTag}
              onArrange={arrange}
            />
          </Rail>
        )
      }
      filters={
        tab === 'sections'
          ? null
          : kinds.map(entry => (
              <Chip
                key={entry}
                active={filters.kind === entry}
                disabled={filters.kind !== entry && (kindCounts.get(entry) ?? 0) === 0}
                count={kindCounts.get(entry) ?? 0}
                onClick={() => setFilters(current => ({ ...current, kind: current.kind === entry ? null : entry }))}
              >
                {STUDY_KIND_LABEL[entry]}
              </Chip>
            ))
      }
      error={adding ? null : error}
      onRetry={() => setReload(count => count + 1)}
      loading={studies === null}
      count={rows.length}
      shown={shown.length}
      onClear={() => setFilters(NO_STUDY_FILTERS)}
      empty={
        tab === 'sections'
          ? { title: 'No studies yet', text: 'Start with the opening you play most, or the structure it reaches.' }
          : { title: 'Nothing here', text: 'No study was written on the older page.' }
      }
      before={
        <>
          {/* only once there is something in the other one: a tab that is always empty is not read */}
          {legacy.length > 0 && (
            <Tabs
              label="Which studies"
              value={tab}
              onChange={setTab}
              tabs={[
                { value: 'sections', label: 'Studies', count: composed.length },
                { value: 'legacy', label: 'Older studies', count: legacy.length },
              ]}
            />
          )}
          <FormDialog
            open={adding}
            onClose={() => setAdding(false)}
            title="New study"
            submit="Create study"
            busy={busy}
            disabled={name.trim().length === 0}
            error={error}
            onSubmit={create}
          >
            <Field label="Name">
              <input
                data-autofocus
                value={name}
                onChange={event => setName(event.target.value)}
                placeholder="Isolated queen’s pawn"
                className={INPUT}
              />
            </Field>
            <Field label="What it is for" hint="It starts blank. You add tags and sections on the study.">
              <input
                value={description}
                onChange={event => setDescription(event.target.value)}
                placeholder="Playing with it and against it"
                className={INPUT}
              />
            </Field>
          </FormDialog>
        </>
      }
    >
      {tab === 'sections' ? (
        <TagSections items={shown} tagsOf={study => study.tags} vocabulary={vocabulary}>
          {(study, others) => (
            <div key={study.id} className="bg-surface border border-line rounded-card overflow-hidden grid items-stretch">
              <ListRow
                href={`/studies/${study.id}`}
                title={study.name}
                sub={
                  <>
                    {study.description && <span className="block">{study.description}</span>}
                    {sectionLine(study)}
                    {/* the heading already says the first one */}
                    {others.length > 0 && (
                      <span className="flex gap-1.5 flex-wrap mt-1.5">
                        <TagPills tags={others} vocabulary={vocabulary} />
                      </span>
                    )}
                  </>
                }
              />
            </div>
          )}
        </TagSections>
      ) : (
        <List>
          {shown.map(study => (
            <ListRow
              key={study.id}
              href={`/studies/${study.id}`}
              lead={<ColorDot color={study.color} size="w-2.5 h-2.5" />}
              title={study.name}
              tags={<Tag>{STUDY_KIND_LABEL[study.kind]}</Tag>}
              sub={study.description}
            >
              <span className="max-nav:hidden text-sm text-ink-3 whitespace-nowrap">{sizeLine(study)}</span>
            </ListRow>
          ))}
        </List>
      )}
    </Library>
  )
}

export default function StudiesPage() {
  return (
    <PageShell title="Studies" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={8} />}>
          <StudiesBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
