'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import BackLink from '@/components/BackLink'
import Chip from '@/components/Chip'
import { FilterGrid, FilterRow } from '@/components/FilterPanel'
import { LoadError, Spinner, errorText } from '@/components/PageShell'
import TagPractice from '@/components/TagPractice'
import StudySectionCard, { type SectionData } from '@/components/StudySectionCard'
import { DEFAULT_FILTERS } from '@/lib/dashboard-filters'
import { clearDraft, draftSuperseded, readDraft, writeDraft } from '@/lib/draft'
import {
  deleteStudyRecord,
  getGames,
  getGuides,
  getModelGames,
  getOpenings,
  getPatterns,
  getSectionTemplates,
  getPatternTags,
  getStudyTags,
  saveSectionTemplate,
  updateStudyRecord,
} from '@/lib/firestore'
import { buildOpeningTree, openingRoute, routeSteps, type RouteStep } from '@/lib/opening'
import { positionKeyMap, scopeGames } from '@/lib/scope'
import { computeSplit } from '@/lib/stats'
import {
  SECTION_KINDS,
  SECTION_KIND_BADGE,
  SECTION_KIND_LABEL,
  emptySection,
  newSectionTemplate,
  sectionCount,
} from '@/lib/study-sections'
import { moveIdTo } from '@/lib/reorder'
import { LIFTED, useReorder } from '@/lib/use-reorder'
import { orderedStudyTags, studyTagName, studyTagPill, type StudyTag } from '@/lib/study-tags'
import { studyRecordBody, studyRecordChanged, toggleTag } from '@/lib/studies'
import type {
  ExerciseGuide,
  GameRecord,
  ModelGame,
  NewStudyRecord,
  OpeningLine,
  PatternRecord,
  StudyRecord,
  StudySection,
  StudySectionKind,
  StudySectionTemplate,
} from '@/types/chess'
import { INPUT } from '@/components/ui'
import Button from '@/components/Button'
import ConfirmDelete from '@/components/ConfirmDelete'
import DraftBanner from '@/components/DraftBanner'


/** A shape that is not a study is not worth restoring, and must not throw later. */
function isStudy(body: unknown): boolean {
  const study = body as NewStudyRecord
  return Boolean(study) && typeof study.name === 'string' && Array.isArray(study.sections)
}

/**
 * A study you composed: a name, what it is for, its tags, and the sections you gave it.
 *
 * The page is the study's own, which is the whole of this: the fixed page drew ten panels
 * on every study whether or not it had anything for them, and improving one of them meant
 * changing the page for all of them. Here the sections come off `studySections` — your
 * own documents, renamed and reworded on one screen and read at the point of display — so
 * a section improved there is improved on every study carrying it, and a study carries
 * only what it is about.
 *
 * Everything else is the fixed page's own bargain, kept: the document renders as soon as
 * the handful of documents it points at are read, the thousand games fill in behind it,
 * a draft on this device outranks the server until the server moves past it, and nothing
 * reaches Firestore until Save.
 */
export default function StudyComposer({
  userId,
  studyId,
  studies,
  onReload,
}: {
  userId: string
  studyId: string
  /** Every study, read once by the page so this and the legacy body share one read. */
  studies: StudyRecord[]
  /** Read the studies again — what Discard and a delete need. */
  onReload: () => void
}) {
  /** What is on screen, edited or not. */
  const [study, setStudy] = useState<NewStudyRecord | null>(null)
  /** The study as Firestore last confirmed it, which is what "unsaved" is measured against. */
  const [stored, setStored] = useState<NewStudyRecord | null>(null)
  const [templates, setTemplates] = useState<StudySectionTemplate[] | null>(null)
  const [patterns, setPatterns] = useState<PatternRecord[]>([])
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [models, setModels] = useState<ModelGame[]>([])
  const [guides, setGuides] = useState<ExerciseGuide[]>([])
  /** The words a study can be filed under, which is what the chips offer. */
  const [vocabulary, setVocabulary] = useState<StudyTag[]>([])
  /** The words patterns are filed under, for the tags on a linked pattern's row. */
  const [patternVocabulary, setPatternVocabulary] = useState<StudyTag[]>([])
  /** null while the thousand game documents are still being read. */
  const [games, setGames] = useState<GameRecord[] | null>(null)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [adding, setAdding] = useState(false)
  const [restored, setRestored] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  const found = useMemo(
    () => studies.find(entry => entry.id === studyId) ?? null,
    [studies, studyId],
  )

  useEffect(() => {
    if (!found) return
    let live = true

    Promise.all([
      // the device's copy first, the server's behind it — see `readLive`
      getSectionTemplates(userId, { onFresh: fresh => live && setTemplates(fresh) }),
      getPatterns(userId, { onFresh: fresh => live && setPatterns(fresh) }),
      getOpenings(userId, { onFresh: fresh => live && setOpenings(fresh) }),
      getModelGames(userId, { onFresh: fresh => live && setModels(fresh) }),
      getStudyTags(userId, { onFresh: fresh => live && setVocabulary(fresh) }),
      getGuides(userId, { onFresh: fresh => live && setGuides(fresh) }),
    ])
      .then(([loadedTemplates, loadedPatterns, loadedOpenings, loadedModels, loadedTags, loadedGuides]) => {
        if (!live) return

        const body = studyRecordBody(found)

        /*
          A draft on this device usually outranks what Firestore has, because it exists
          only where edits were made and not saved. It is restored rather than offered —
          being asked a question before you can see your own study is worse — unless
          another device has saved since, in which case it is work already moved past.

          Seeded here rather than in the effect's own body: a synchronous `setState` in an
          effect cascades renders, which is what the purity rule forbids, and the sections
          cannot be drawn before their templates are read anyway.
        */
        const draft = readDraft<NewStudyRecord>('studydoc', userId, studyId, isStudy)
        const superseded = draft !== null && draftSuperseded(draft.editedAt, found.updatedAt)

        if (draft && !superseded && studyRecordChanged(draft.body, body)) {
          setStudy(draft.body)
          setRestored(draft.editedAt)
        } else {
          if (draft) clearDraft('studydoc', userId, studyId)
          setStudy(body)
          setRestored(null)
        }
        setStored(body)

        setTemplates(loadedTemplates)
        setPatterns(loadedPatterns)
        setOpenings(loadedOpenings)
        setModels(loadedModels)
        setVocabulary(loadedTags)
        setGuides(loadedGuides)
        setLoadError(null)
      })
      .catch(caught => {
        if (!live) return
        setLoadError(errorText(caught, 'Could not load this study.'))
      })

    // only a label on the pattern rows, so it never holds the page up or fails it
    getPatternTags(userId, { onFresh: fresh => live && setPatternVocabulary(fresh) })
      .then(tags => live && setPatternVocabulary(tags))
      .catch(() => {})

    return () => {
      live = false
    }
  }, [userId, studyId, found, reload])

  /**
   * An edit changes the screen; an effect puts it on the device; a button writes it.
   *
   * The updater form rather than a finished value, for the reason the plan page learned
   * it: handlers in one React batch all read from the same rendered snapshot, so two
   * edits dispatched together would leave only the last.
   */
  const edit = useCallback((update: (current: NewStudyRecord) => NewStudyRecord) => {
    setStudy(current => (current ? update(current) : current))
  }, [])

  /** One section changed, found by id rather than by the index a render captured. */
  const editSection = useCallback(
    (id: string, update: (current: StudySection) => StudySection) =>
      edit(current => ({
        ...current,
        sections: current.sections.map(section => (section.id === id ? update(section) : section)),
      })),
    [edit],
  )

  const unsaved = study !== null && stored !== null && studyRecordChanged(study, stored)

  useEffect(() => {
    if (study && unsaved) writeDraft('studydoc', userId, studyId, studyRecordBody(study))
  }, [study, unsaved, userId, studyId])

  /** The browser's own warning, for the one exit the draft cannot cover. */
  useEffect(() => {
    if (!unsaved) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  const tree = useMemo(() => buildOpeningTree(openings), [openings])

  /**
   * Every opening id this study points at, from every openings section it has.
   *
   * One answer to which lines this study is about, however many sections name them, so a
   * results section cannot disagree with its neighbour — and deduplicated, because two
   * sections naming one line still mean one line.
   */
  const openingIds = useMemo(
    () => [...new Set((study?.sections ?? []).flatMap(section => section.openingIds ?? []))],
    [study],
  )

  /*
    The games are a read of the whole collection and a replay of every one, so they are
    fetched only once the study covers an opening — the only sections that count them.
    A study with none never pays for them; one that gains an openings section while being
    edited fetches them then.
  */
  const covers = openingIds.length > 0
  useEffect(() => {
    if (!covers || games !== null) return
    let live = true
    getGames(userId)
      .then(loaded => live && setGames(loaded))
      // a failed game read costs the sections that count games, not the study
      .catch(() => live && setGames([]))
    return () => {
      live = false
    }
  }, [covers, games, userId])
  const positionKeys = useMemo(() => positionKeyMap(covers ? (games ?? []) : []), [covers, games])

  /**
   * Every game that reached any of those lines.
   *
   * The union rather than one line's slice, because a study is allowed to cover several
   * ways of reaching the same thing — and deduplicated by id, because a game reaching two
   * of them is one game. Each line's own slice is the dashboard's, so what is counted here
   * and what the dashboard shows for that line can never disagree.
   */
  const slice = useMemo(() => {
    if (openingIds.length === 0 || games === null) return []

    const seen = new Set<string>()
    const out: GameRecord[] = []
    for (const openingId of openingIds) {
      for (const game of scopeGames(games, tree, positionKeys, {
        ...DEFAULT_FILTERS,
        opening: openingId,
      })) {
        if (seen.has(game.id)) continue
        seen.add(game.id)
        out.push(game)
      }
    }
    return out.sort((a, b) => b.playedAt - a.playedAt)
  }, [openingIds, games, tree, positionKeys])

  const split = useMemo(() => computeSplit(slice), [slice])

  const routes = useMemo(() => {
    const map = new Map<string, RouteStep[]>()
    for (const game of slice.slice(0, 8)) {
      const steps = routeSteps(openingRoute(tree, game, positionKeys.get(game.id) ?? new Map()))
      if (steps.length > 0) map.set(game.id, steps)
    }
    return map
  }, [slice, tree, positionKeys])

  const here = `/studies/${studyId}`

  const sectionOrder = useReorder(study?.sections.map(section => section.id) ?? [], (id, to) =>
    edit(current => ({ ...current, sections: moveIdTo(current.sections, id, to) })),
  )

  const data: SectionData = useMemo(
    () => ({
      userId,
      here,
      studyId,
      studies,
      patterns,
      openings,
      models,
      guides,
      games,
      slice,
      split,
      routes,
      tree,
      openingIds,
      vocabulary,
      patternVocabulary,
    }),
    [
      userId,
      here,
      studyId,
      studies,
      patterns,
      openings,
      models,
      guides,
      games,
      slice,
      split,
      routes,
      tree,
      openingIds,
      vocabulary,
      patternVocabulary,
    ],
  )

  const templateById = useMemo(
    () => new Map((templates ?? []).map(template => [template.id, template])),
    [templates],
  )

  /**
   * What the picker offers: the vocabulary, then anything this study carries that is not
   * in it.
   *
   * The second half is not a loophole, it is what keeps the screen honest while the list
   * is half written — a word typed on this study before the maintainer existed is real,
   * and a picker that could not draw it would be a tag you could neither read nor take
   * off. Adopting it is a press on the maintainer.
   */
  const known = useMemo(
    () => [
      ...vocabulary.map(tag => tag.id),
      ...(study?.tags ?? []).filter(tag => !vocabulary.some(entry => entry.id === tag)),
    ],
    [vocabulary, study],
  )

  async function commit() {
    if (!study) return

    setSaving(true)
    setError(null)
    const body = studyRecordBody(study)
    try {
      await updateStudyRecord(userId, studyId, study)
      setStored(body)
      clearDraft('studydoc', userId, studyId)
      setRestored(null)
      // so the studies this page points at — and the tags it offers — are what is stored
      onReload()
    } catch (caught) {
      setError(errorText(caught, 'Could not save this study — your changes are still here.'))
    } finally {
      setSaving(false)
    }
  }

  const addSection = (template: StudySectionTemplate) =>
    edit(current => ({ ...current, sections: [...current.sections, emptySection(template)] }))

  /** A kind none of your sections is yet: set up with its own wording, then added like any other. */
  async function addKind(kind: StudySectionKind) {
    setSaving(true)
    setError(null)
    try {
      const body = newSectionTemplate(kind)
      const template = { ...body, id: await saveSectionTemplate(userId, body) }
      setTemplates(current => [...(current ?? []), template])
      addSection(template)
    } catch (caught) {
      setError(errorText(caught, 'Could not add that section.'))
    } finally {
      setSaving(false)
    }
  }

  /** Throw the draft away and take what Firestore has. */
  function discard() {
    clearDraft('studydoc', userId, studyId)
    setRestored(null)
    setReload(count => count + 1)
    onReload()
  }

  async function remove() {
    setSaving(true)
    try {
      await deleteStudyRecord(userId, studyId)
      clearDraft('studydoc', userId, studyId)
      window.location.href = '/studies'
    } catch (caught) {
      setError(errorText(caught, 'Could not delete this study.'))
      setSaving(false)
    }
  }

  if (loadError) return <LoadError message={loadError} onRetry={() => setReload(n => n + 1)} />

  if (!study) {
    return (
      <div className="py-16 flex justify-center">
        <Spinner size="w-6 h-6" />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <BackLink fallback={{ href: '/studies', label: 'All studies' }} />

      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div
          className={`min-w-0 flex flex-col gap-1.5 ${editing ? 'flex-1 basis-[24rem] max-w-2xl' : ''}`}
        >
          {editing ? (
            <input
              value={study.name}
              onChange={event => edit(current => ({ ...current, name: event.target.value }))}
              className={`${INPUT} text-lg w-full`}
            />
          ) : (
            <h2 className="text-xl font-semibold text-zinc-100">{study.name}</h2>
          )}

          {editing ? (
            <textarea
              value={study.description}
              onChange={event => edit(current => ({ ...current, description: event.target.value }))}
              rows={3}
              placeholder="What this study is for, in one line"
              className={`${INPUT} resize-y w-full`}
            />
          ) : (
            study.description.length > 0 && (
              <p className="text-sm text-zinc-400 max-w-2xl">{study.description}</p>
            )
          )}
        </div>

        <div className="flex items-center gap-x-3 gap-y-2 flex-wrap justify-end">
          {editing && (
            <ConfirmDelete onConfirm={remove} />
          )}

          <button
            onClick={() => setEditing(current => !current)}
            title={editing ? 'Stop editing and read it back' : 'Write on this study'}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
              editing
                ? 'bg-zinc-800 text-zinc-100 border-zinc-600'
                : 'bg-transparent text-zinc-400 border-zinc-800 hover:text-zinc-100 hover:border-zinc-600'
            }`}
          >
            {editing ? 'Done editing' : 'Edit'}
          </button>

          {unsaved && (
            <button
              onClick={discard}
              title="Throw away everything since the last save and reload the stored study"
              className="text-xs text-zinc-600 hover:text-zinc-300 transition-colors"
            >
              Discard
            </button>
          )}

          <Button
            onClick={commit}
            disabled={!unsaved || saving}
            title={
              unsaved
                ? 'Write every change since the last save, in one go'
                : 'Everything here is saved'
            }
          >
            {saving ? 'Saving…' : unsaved ? 'Save changes' : 'Saved'}
          </Button>
        </div>
      </div>

      {/*
        The tags: what this study is about. A list you maintain rather than a box you
        type into — a tag is what the finder narrows by, and a vocabulary you extend by
        typing is one where `isolani` and `isolated pawn` are two rows describing one
        thing. The words are offered; adding one is a deliberate act, on the maintainer.
      */}
      {editing ? (
        <FilterGrid>
          <FilterRow label="Tags" title="What this study is about, from the words you maintain.">
            {known.length === 0 ? (
              <span className="text-xs text-zinc-600">
                No tags yet —{' '}
                <Link href="/tags?tab=studies" className="text-zinc-400 hover:text-zinc-100 underline">
                  write the vocabulary
                </Link>
              </span>
            ) : (
              <>
                {known.map(tag => (
                  <Chip
                    key={tag}
                    active={study.tags.includes(tag)}
                    onClick={() => edit(current => toggleTag(current, tag))}
                    title={
                      // a word carried from before the vocabulary existed says so rather
                      // than looking like a tag you could pick on the next study
                      vocabulary.some(entry => entry.id === tag)
                        ? undefined
                        : 'Not in your vocabulary — adopt it on the tags page'
                    }
                  >
                    {studyTagName(tag, vocabulary)}
                  </Chip>
                ))}
                <Link
                  href="/tags?tab=studies"
                  className="text-xs text-zinc-600 hover:text-zinc-300 transition-colors"
                >
                  edit the tags
                </Link>
              </>
            )}
          </FilterRow>
        </FilterGrid>
      ) : (
        study.tags.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {orderedStudyTags(study.tags, vocabulary).map(tag => (
              <Link
                key={tag}
                href={`/studies?tag=${encodeURIComponent(tag)}`}
                title={`Every study tagged ${studyTagName(tag, vocabulary)}`}
                className={`text-[11px] px-2 py-0.5 rounded-full border hover:brightness-125 transition ${studyTagPill(tag, vocabulary)}`}
              >
                {studyTagName(tag, vocabulary)}
              </Link>
            ))}
          </div>
        )
      )}

      {!editing && <TagPractice userId={userId} field="studyIds" id={studyId} />}

      {restored !== null && <DraftBanner at={restored} what="study" discard />}

      {error && <p className="text-xs text-red-400">{error}</p>}

      {templates === null ? (
        <div className="py-16 flex justify-center">
          <Spinner size="w-6 h-6" />
        </div>
      ) : (
        <>
          {sectionOrder
            .arrange(study.sections, section => section.id)
            .map(section => (
              <div
                key={section.id}
                {...sectionOrder.item(section.id)}
                className={sectionOrder.dragging === section.id ? LIFTED : ''}
              >
                <StudySectionCard
                  section={section}
                  template={templateById.get(section.templateId) ?? null}
                  editing={editing}
                  data={data}
                  onChange={update => editSection(section.id, update)}
                  onRemove={() =>
                    edit(current => ({
                      ...current,
                      sections: current.sections.filter(entry => entry.id !== section.id),
                    }))
                  }
                  handle={sectionOrder.handle(section.id)}
                />
              </div>
            ))}

          {study.sections.length === 0 && !editing && (
            <p className="py-10 text-center text-sm text-zinc-500">
              Nothing in this study yet. Press Edit and add the sections it needs.
            </p>
          )}

          {editing && (
            /*
              Adding a section is picking one of yours, not inventing one here: a section
              is a document shared by every study using it, so the place it is created is
              the templates screen and the place it is used is this list.
            */
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <button
                  onClick={() => setAdding(current => !current)}
                  className="text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
                >
                  {adding ? '− Done adding' : '+ Add a section'}
                </button>
                <Link
                  href="/studies/templates"
                  className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
                >
                  Section templates →
                </Link>
              </div>

              {adding &&
                (templates.length === 0 ? (
                  <p className="text-sm text-zinc-600">
                    No sections set up yet. The{' '}
                    <Link href="/studies/templates" className="text-zinc-300 underline">
                      templates screen
                    </Link>{' '}
                    is where one is made — or where the starter set is added in one press.
                  </p>
                ) : (
                  <div className="flex flex-col divide-y divide-zinc-800 border border-zinc-800 rounded-xl overflow-hidden">
                    {templates.map(template => {
                      const used = study.sections.filter(
                        section => section.templateId === template.id,
                      ).length

                      return (
                        <button
                          key={template.id}
                          onClick={() => addSection(template)}
                          className="flex items-center gap-3 px-4 py-3 bg-zinc-950 hover:bg-zinc-900 text-left transition-colors"
                        >
                          <span
                            className={`shrink-0 text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded border ${
                              SECTION_KIND_BADGE[template.kind]
                            }`}
                          >
                            {SECTION_KIND_LABEL[template.kind]}
                          </span>
                          <span className="min-w-0 flex-1 flex flex-col">
                            <span className="text-sm text-zinc-200 truncate">{template.title}</span>
                            {template.hint.length > 0 && (
                              <span className="text-xs text-zinc-600 truncate">
                                {template.hint}
                              </span>
                            )}
                          </span>
                          {/*
                            A section can be added twice — two prose sections is the whole
                            point of a section being a template — so this says how many are
                            on the study rather than disabling the row.
                          */}
                          {used > 0 && (
                            <span className="shrink-0 text-xs text-zinc-600">
                              {used} on this study
                            </span>
                          )}
                        </button>
                      )
                    })}
                    {SECTION_KINDS.filter(spec => !templates.some(one => one.kind === spec.kind)).map(spec => (
                      <button
                        key={spec.kind}
                        onClick={() => addKind(spec.kind)}
                        disabled={saving}
                        className="flex items-center gap-3 px-4 py-3 bg-zinc-950 hover:bg-zinc-900 text-left transition-colors disabled:opacity-40"
                      >
                        <span
                          className={`shrink-0 text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded border ${
                            SECTION_KIND_BADGE[spec.kind]
                          }`}
                        >
                          {spec.label}
                        </span>
                        <span className="min-w-0 flex-1 flex flex-col">
                          <span className="text-sm text-zinc-200 truncate">{spec.title}</span>
                          <span className="text-xs text-zinc-600 truncate">{spec.prompt}</span>
                        </span>
                        <span className="shrink-0 text-xs text-zinc-600">new to your sections</span>
                      </button>
                    ))}
                  </div>
                ))}
            </div>
          )}

          {study.sections.length > 0 && (
            <p className="text-xs text-zinc-600">
              {study.sections.length} section{study.sections.length === 1 ? '' : 's'} ·{' '}
              {study.sections.filter(section => sectionCount(section) > 0).length} with something in
            </p>
          )}
        </>
      )}
    </div>
  )
}
