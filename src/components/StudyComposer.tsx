'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Button from '@/components/Button'
import ColorDot from '@/components/ColorDot'
import ConfirmDelete from '@/components/ConfirmDelete'
import DraftBanner from '@/components/DraftBanner'
import { Caption, Field } from '@/components/Label'
import Modal from '@/components/Modal'
import { LoadError, errorText } from '@/components/PageShell'
import Panel from '@/components/Section'
import RepertoireLinks from '@/components/RepertoireLinks'
import StudySectionCard, { type SectionData } from '@/components/StudySectionCard'
import TagPills from '@/components/TagPills'
import TagPractice from '@/components/TagPractice'
import VocabularyChips from '@/components/VocabularyChips'
import { INPUT, LINK, TEXTAREA } from '@/components/ui'
import PageHeader from '@/components/ui/PageHeader'
import Segmented from '@/components/ui/Segmented'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import Tag from '@/components/ui/Tag'
import { useCrumb } from '@/lib/use-crumb'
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
  SECTION_KIND_LABEL,
  emptySection,
  newSectionTemplate,
  sectionCount,
} from '@/lib/study-sections'
import { moveIdTo } from '@/lib/reorder'
import { LIFTED, useReorder } from '@/lib/use-reorder'
import { orderedStudyTags, studyTagName, type StudyTag } from '@/lib/study-tags'
import {
  FIXED_PANELS,
  STUDY_KINDS,
  STUDY_KIND_HINT,
  STUDY_KIND_LABEL,
  fixedSections,
  studiesLeadingTo,
  studyOpeningIds,
  studyRecordBody,
  studyRecordChanged,
  withFixedSection,
} from '@/lib/studies'
import { answersTwice } from '@/lib/changed-reads'
import { COLOR_LABEL } from '@/types/chess'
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

/** A shape that is not a study is not worth restoring, and must not throw later. */
function isStudy(body: unknown): boolean {
  const study = body as NewStudyRecord
  return Boolean(study) && typeof study.name === 'string' && Array.isArray(study.sections)
}

/**
 * One study: read as a document, and written behind Edit.
 *
 * What it holds is its sections, which are yours and shared between studies. A study from
 * before those is drawn by the same page, its panels read as sections and written back to
 * the fields they were always kept in.
 *
 * It renders as soon as the few documents it points at are read, the games fill in behind
 * it, a draft on this device outranks the server until the server moves past it, and
 * nothing reaches Firestore until Save.
 */
export default function StudyComposer({
  userId,
  studyId,
  studies,
  onReload,
}: {
  userId: string
  studyId: string
  /** Every study, for the ones a section links to. */
  studies: StudyRecord[]
  /** Read the studies again — what Discard and a delete need. */
  onReload: () => void
}) {
  const crumb = useCrumb({ href: '/studies', label: 'Studies' })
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

    const templatesRead = answersTwice<StudySectionTemplate[]>(fresh => live && setTemplates(fresh))
    const patternsRead = answersTwice<PatternRecord[]>(fresh => live && setPatterns(fresh))
    const openingsRead = answersTwice<OpeningLine[]>(fresh => live && setOpenings(fresh))
    const modelsRead = answersTwice<ModelGame[]>(fresh => live && setModels(fresh))
    const vocabularyRead = answersTwice<StudyTag[]>(fresh => live && setVocabulary(fresh))
    const guidesRead = answersTwice<ExerciseGuide[]>(fresh => live && setGuides(fresh))
    Promise.all([
      // the device's copy first, the server's behind it — see `readLive`
      getSectionTemplates(userId, templatesRead),
      getPatterns(userId, patternsRead),
      getOpenings(userId, openingsRead),
      getModelGames(userId, modelsRead),
      getStudyTags(userId, vocabularyRead),
      getGuides(userId, guidesRead),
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

        templatesRead.first(loadedTemplates)
        patternsRead.first(loadedPatterns)
        openingsRead.first(loadedOpenings)
        modelsRead.first(loadedModels)
        vocabularyRead.first(loadedTags)
        guidesRead.first(loadedGuides)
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
      edit(current => {
        if (current.format === 'sections') {
          return {
            ...current,
            sections: current.sections.map(section => (section.id === id ? update(section) : section)),
          }
        }
        const section = fixedSections(current).find(entry => entry.id === id)
        return section ? withFixedSection(current, update(section)) : current
      }),
    [edit],
  )

  /** Whether this is a study from before sections, whose panels are read as if they were. */
  const fixed = study !== null && study.format !== 'sections'
  const sections = useMemo(
    () => (!study ? [] : study.format === 'sections' ? study.sections : fixedSections(study)),
    [study],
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
    () => [...new Set(sections.flatMap(section => section.openingIds ?? []))],
    [sections],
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
      fixed,
      studies,
      patterns,
      openings,
      models,
      guides,
      games,
      slice,
      split,
      routes,
      openingIds,
      vocabulary,
      patternVocabulary,
    }),
    [
      userId,
      here,
      studyId,
      fixed,
      studies,
      patterns,
      openings,
      models,
      guides,
      games,
      slice,
      split,
      routes,
      openingIds,
      vocabulary,
      patternVocabulary,
    ],
  )

  const templateById = useMemo(
    () => new Map((fixed ? FIXED_PANELS : (templates ?? [])).map(template => [template.id, template])),
    [fixed, templates],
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
      setError(errorText(caught, 'Could not save this study. Your changes are still here.'))
    } finally {
      setSaving(false)
    }
  }

  const addSection = (template: StudySectionTemplate) => {
    edit(current => ({ ...current, sections: [...current.sections, emptySection(template)] }))
    setAdding(false)
  }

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

  if (!study || templates === null) return <Skeleton rows={8} />

  const card = (section: StudySection, split = false) => (
    <StudySectionCard
      key={section.id}
      section={section}
      template={templateById.get(section.templateId) ?? null}
      editing={editing}
      split={split}
      data={data}
      onChange={update => editSection(section.id, update)}
      onEdit={() => setEditing(true)}
      onRemove={
        fixed
          ? undefined
          : () => edit(current => ({ ...current, sections: current.sections.filter(entry => entry.id !== section.id) }))
      }
      handle={fixed ? undefined : sectionOrder.handle(section.id)}
    />
  )

  // the fixed panels were on every study whether or not it had anything for them, so an
  // empty one is only drawn while writing; a section you added says what belongs in it
  const reading = fixed
    ? sections.filter(
        section => sectionCount(section) > 0 || (section.id === 'results' && openingIds.length > 0) ||
          (section.id === 'leads' && studiesLeadingTo(studies, studyId).length > 0),
      )
    : sections
  const boards = reading.filter(section => templateById.get(section.templateId)?.kind === 'boards')
  // one board sits beside what is written about it; several each take their own row
  const beside = boards.length === 1 && reading.length > 1 ? boards[0] : null

  return (
    <>
      <PageHeader
        crumb={crumb}
        title={study.name || 'Untitled study'}
        sub={study.description}
        tags={
          fixed ? (
            <>
              <ColorDot color={study.color} size="w-2.5 h-2.5" />
              <Tag>{STUDY_KIND_LABEL[study.kind]}</Tag>
            </>
          ) : (
            orderedStudyTags(study.tags, vocabulary).map(tag => (
              <Link
                key={tag}
                href={`/studies?tag=${encodeURIComponent(tag)}`}
                title={`Every study tagged ${studyTagName(tag, vocabulary)}`}
              >
                <TagPills tags={[tag]} vocabulary={vocabulary} />
              </Link>
            ))
          )
        }
        actions={
          <>
            {unsaved && (
              <Button kind="quiet" onClick={discard} title="Drop everything since the last save and read the study again">
                Discard changes
              </Button>
            )}
            <Button kind="default" icon={editing ? 'check' : 'edit'} onClick={() => setEditing(current => !current)}>
              {editing ? 'Done editing' : 'Edit'}
            </Button>
            {(editing || unsaved) && (
              <Button onClick={commit} disabled={!unsaved} busy={saving}>
                {unsaved ? 'Save changes' : 'Saved'}
              </Button>
            )}
          </>
        }
      />

      {restored !== null && unsaved && <DraftBanner at={restored} what="study" discard />}
      {error && <Notice tone="bad">{error}</Notice>}

      {editing ? (
        <>
          <Panel title="About this study">
            <Field label="Name">
              <input
                value={study.name}
                onChange={event => edit(current => ({ ...current, name: event.target.value }))}
                className={INPUT}
              />
            </Field>
            <Field label="What it is for">
              <textarea
                value={study.description}
                onChange={event => edit(current => ({ ...current, description: event.target.value }))}
                rows={2}
                className={TEXTAREA}
              />
            </Field>
            {fixed ? (
              <div className="flex gap-x-6 gap-y-4 flex-wrap">
                <div className="flex flex-col gap-1.5">
                  <Caption>Kind</Caption>
                  <Segmented
                    label="Kind"
                    value={study.kind}
                    options={STUDY_KINDS.map(kind => ({ value: kind, label: STUDY_KIND_LABEL[kind], title: STUDY_KIND_HINT[kind] }))}
                    onChange={kind => edit(current => ({ ...current, kind }))}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Caption>Side</Caption>
                  <Segmented
                    label="Side"
                    value={study.color}
                    options={(['any', 'white', 'black'] as const).map(color => ({ value: color, label: COLOR_LABEL[color] }))}
                    onChange={color => edit(current => ({ ...current, color }))}
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <Caption>Tags</Caption>
                <VocabularyChips
                  tags={study.tags}
                  vocabulary={vocabulary}
                  kind="studies"
                  onChange={tags => edit(current => ({ ...current, tags }))}
                />
              </div>
            )}
          </Panel>

          {fixed
            ? sections.map(section => card(section))
            : sectionOrder
                .arrange(sections, section => section.id)
                .map(section => (
                  <div
                    key={section.id}
                    {...sectionOrder.item(section.id)}
                    className={sectionOrder.dragging === section.id ? LIFTED : ''}
                  >
                    {card(section)}
                  </div>
                ))}

          <div className="flex items-center gap-2 flex-wrap">
            {!fixed && (
              <Button kind="default" icon="plus" onClick={() => setAdding(true)}>
                Add a section
              </Button>
            )}
            <ConfirmDelete
              label="Delete study"
              ask={`Delete ${study.name || 'this study'}?`}
              warning="What is written in it goes too. The patterns, games and lines it links to stay."
              className="ml-auto"
              onConfirm={remove}
            />
          </div>
        </>
      ) : reading.length === 0 ? (
        <EmptyState
          title="Nothing written yet"
          action={<Button onClick={() => setEditing(true)}>Start writing</Button>}
        >
          {fixed ? 'Its sections are waiting to be filled in.' : 'Add the sections this study needs.'}
        </EmptyState>
      ) : (
        <div className={beside ? 'grid nav:grid-cols-2 gap-8 items-start' : 'flex flex-col gap-8'}>
          {beside ? (
            <>
              <div className="min-w-0 flex flex-col gap-8">
                {reading.filter(section => section !== beside).map(section => card(section))}
              </div>
              <div className="min-w-0 nav:sticky nav:top-6">{card(beside)}</div>
            </>
          ) : (
            reading.map(section => card(section, true))
          )}
        </div>
      )}

      {!editing && (
        <RepertoireLinks
          userId={userId}
          openings={openings.filter(opening => studyOpeningIds(study).includes(opening.id))}
        />
      )}
      {!editing && <TagPractice userId={userId} field="studyIds" id={studyId} />}

      <Modal open={adding} onClose={() => setAdding(false)} title="Add a section" width="34rem">
        <div className="divide-y divide-line">
          {templates.map(template => {
            const used = sections.filter(section => section.templateId === template.id).length
            return (
              <SectionChoice
                key={template.id}
                title={template.title}
                kind={SECTION_KIND_LABEL[template.kind]}
                hint={template.hint}
                // the same one can be added twice, so this says so rather than stopping you
                aside={used > 0 ? `${used} here already` : undefined}
                onPick={() => addSection(template)}
              />
            )
          })}
          {SECTION_KINDS.filter(spec => !templates.some(one => one.kind === spec.kind)).map(spec => (
            <SectionChoice
              key={spec.kind}
              title={spec.title}
              kind={spec.label}
              hint={spec.prompt}
              disabled={saving}
              onPick={() => addKind(spec.kind)}
            />
          ))}
        </div>
        <p className="px-5 py-4 border-t border-line text-sm text-ink-3">
          <Link href="/studies/templates" className={LINK}>
            Change what your sections are called and ask for
          </Link>
        </p>
      </Modal>
    </>
  )
}

/** One kind of section in the list of what can be added. */
function SectionChoice({
  title,
  kind,
  hint,
  aside,
  disabled,
  onPick,
}: {
  title: string
  kind: string
  hint: string
  aside?: string
  disabled?: boolean
  onPick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={disabled}
      className="w-full px-5 py-3 flex flex-col text-left hover:bg-raised transition-colors disabled:opacity-45"
    >
      <span className="flex items-center gap-2 flex-wrap">
        <span className="font-medium text-ink">{title}</span>
        <Tag>{kind}</Tag>
        {aside && <span className="text-sm text-ink-3">{aside}</span>}
      </span>
      {hint && <span className="text-sm text-ink-3">{hint}</span>}
    </button>
  )
}
