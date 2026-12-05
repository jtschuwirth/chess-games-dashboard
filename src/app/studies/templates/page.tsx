'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import BackLink from '@/components/BackLink'
import Chip from '@/components/Chip'
import { FilterGrid, FilterRow } from '@/components/FilterPanel'
import PageShell, { LoadError, Spinner, errorText } from '@/components/PageShell'
import Panel from '@/components/Section'
import {
  deleteSectionTemplate,
  getSectionTemplates,
  getStudies,
  saveSectionTemplate,
  updateSectionTemplate,
} from '@/lib/firestore'
import {
  SECTION_KINDS,
  SECTION_KIND_BADGE,
  SECTION_KIND_LABEL,
  STARTER_SECTIONS,
  newSectionTemplate,
  sectionKind,
  sectionTemplateBody,
  sectionTemplateChanged,
} from '@/lib/study-sections'
import type {
  NewStudySectionTemplate,
  StudyRecord,
  StudySectionKind,
  StudySectionTemplate,
} from '@/types/chess'

const INPUT =
  'bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-600 placeholder:text-zinc-600'

/**
 * The sections a study can be made of, as documents you edit.
 *
 * This is the screen the studies section turns on. A study used to be ten fixed panels,
 * so improving one of them meant changing the page for every study at once — and a study
 * that wanted an eleventh had nowhere to put it. Here a section is a document: its name,
 * its prompt and the knobs its kind offers, read at the point of display and stored
 * nowhere else. So rewording one rewords it on every study already carrying it with
 * nothing rewritten — the tag vocabulary's bargain — and a new one is a row here rather
 * than a deploy.
 *
 * What a section is *made of* is the part that stays in code: `SECTION_KINDS` is short
 * because each entry is a different editor, and a section you cannot file under one of
 * them is usually two sections. Everything above that is yours.
 */
function TemplatesBody({ userId }: { userId: string }) {
  const [templates, setTemplates] = useState<StudySectionTemplate[] | null>(null)
  const [studies, setStudies] = useState<StudyRecord[]>([])
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState<NewStudySectionTemplate | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let live = true

    /*
      The studies are read beside the templates, and they are what makes a delete
      honest: the ✕ beside a section says how many studies are still using it, and
      deleting one they use would leave those studies holding content with no editor
      behind it. The maintainer on the profile page reads its games for the same reason.
    */
    Promise.all([getSectionTemplates(userId), getStudies(userId)])
      .then(([loadedTemplates, loadedStudies]) => {
        if (!live) return
        setTemplates(loadedTemplates)
        setStudies(loadedStudies)
        setLoadError(null)
      })
      .catch(caught => {
        if (!live) return
        setLoadError(errorText(caught, 'Could not load your sections.'))
      })

    return () => {
      live = false
    }
  }, [userId, reload])

  /** How many studies carry each section — what decides whether it can be deleted. */
  const usage = useMemo(() => {
    const counts = new Map<string, number>()
    for (const study of studies) {
      for (const id of new Set(study.sections.map(section => section.templateId))) {
        counts.set(id, (counts.get(id) ?? 0) + 1)
      }
    }
    return counts
  }, [studies])

  async function create() {
    if (!draft || draft.title.trim().length === 0) return

    setBusy('new')
    setError(null)
    try {
      const id = await saveSectionTemplate(userId, draft)
      setTemplates(current => [
        ...(current ?? []),
        { ...sectionTemplateBody(draft), id } as StudySectionTemplate,
      ])
      setDraft(null)
      setAdding(false)
    } catch (caught) {
      setError(errorText(caught, 'Could not save that section.'))
    } finally {
      setBusy(null)
    }
  }

  async function addStarterSet() {
    setBusy('starter')
    setError(null)
    try {
      // one at a time, in order, because `createdAt` is what they are read back in and
      // a batch would stamp them all the same millisecond
      const added: StudySectionTemplate[] = []
      for (const [index, starter] of STARTER_SECTIONS.entries()) {
        const body: NewStudySectionTemplate = { ...starter, createdAt: Date.now() + index }
        const id = await saveSectionTemplate(userId, body)
        added.push({ ...sectionTemplateBody(body), id } as StudySectionTemplate)
      }
      setTemplates(current => [...(current ?? []), ...added])
    } catch (caught) {
      setError(errorText(caught, 'Could not add the starter set.'))
    } finally {
      setBusy(null)
    }
  }

  async function save(template: StudySectionTemplate) {
    setBusy(template.id)
    setError(null)
    try {
      const savedAt = await updateSectionTemplate(userId, template.id, template)
      setTemplates(current =>
        (current ?? []).map(entry =>
          entry.id === template.id ? { ...template, updatedAt: savedAt } : entry,
        ),
      )
    } catch (caught) {
      setError(errorText(caught, 'Could not save that section.'))
    } finally {
      setBusy(null)
    }
  }

  async function remove(templateId: string) {
    setBusy(templateId)
    setError(null)
    try {
      await deleteSectionTemplate(userId, templateId)
      setTemplates(current => (current ?? []).filter(entry => entry.id !== templateId))
    } catch (caught) {
      setError(errorText(caught, 'Could not delete that section.'))
    } finally {
      setBusy(null)
    }
  }

  if (loadError) {
    return <LoadError message={loadError} onRetry={() => setReload(count => count + 1)} />
  }

  return (
    <div className="flex flex-col gap-4">
      <BackLink fallback={{ href: '/studies', label: 'All studies' }} />

      <div className="flex items-start justify-between gap-3 flex-wrap">
        <p className="text-sm text-zinc-500 max-w-xl">
          The sections a study can be made of. A study starts blank and you add what it is
          about, so an endgame study carries no empty Openings panel — and a section
          reworded here is reworded on every study already carrying it.
        </p>
        {!adding && (
          <button
            onClick={() => {
              setAdding(true)
              setDraft(newSectionTemplate('prose', Date.now()))
            }}
            className="px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors shrink-0"
          >
            New section
          </button>
        )}
      </div>

      {adding && draft && (
        <Panel id="studysections-new" title="A new section">
          <Editor
            template={draft}
            onChange={setDraft}
            kindEditable
            usedBy={0}
          />
          {error && <p className="text-xs text-red-400">{error}</p>}
          <div className="flex items-center gap-3">
            <button
              onClick={create}
              disabled={busy !== null || draft.title.trim().length === 0}
              className="px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors disabled:opacity-40"
            >
              {busy === 'new' ? 'Saving…' : 'Create section'}
            </button>
            <button
              onClick={() => {
                setAdding(false)
                setDraft(null)
              }}
              className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
            >
              Cancel
            </button>
          </div>
        </Panel>
      )}

      {error && !adding && <p className="text-xs text-red-400">{error}</p>}

      {templates === null ? (
        <div className="py-16 flex justify-center">
          <Spinner size="w-6 h-6" />
        </div>
      ) : templates.length === 0 ? (
        /*
          The set the fixed page had, offered rather than written on first load: seeding
          somebody's own collection without being asked is a write nobody pressed, and
          these are a starting point rather than the answer — which is the whole reason
          they are documents now.
        */
        <div className="py-12 flex flex-col items-center gap-4 text-center">
          <p className="text-sm text-zinc-500 max-w-md">
            No sections yet. Make one, or start from the ten the old study page had — an
            overview, boards, plans for both sides, patterns, the studies it leads into,
            model games, openings, your games there, line studies and references.
          </p>
          <button
            onClick={addStarterSet}
            disabled={busy !== null}
            className="px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors disabled:opacity-40"
          >
            {busy === 'starter' ? 'Adding…' : 'Add the starter set'}
          </button>
        </div>
      ) : (
        templates.map(template => (
          <TemplateCard
            /*
              Keyed by when it was last saved, so the card is a fresh one when the stored
              copy moves under it rather than a state sync in an effect — which would
              cascade renders and is what the purity rule forbids.
            */
            key={`${template.id}:${template.updatedAt ?? 0}`}
            template={template}
            usedBy={usage.get(template.id) ?? 0}
            busy={busy === template.id}
            onSave={save}
            onRemove={() => remove(template.id)}
          />
        ))
      )}

      {templates !== null && templates.length > 0 && (
        <p className="text-xs text-zinc-600">
          {templates.length} section{templates.length === 1 ? '' : 's'} ·{' '}
          <Link href="/studies" className="text-zinc-400 hover:text-zinc-100">
            back to the studies
          </Link>
        </p>
      )}
    </div>
  )
}

/**
 * One section, edited where it is read.
 *
 * It holds its own working copy rather than writing through to the list, because a
 * section is saved by a button: the kind, the title, the prompt and the options are one
 * change to make together, and a field that saved itself as you typed would write a
 * half-renamed section to every study using it.
 */
function TemplateCard({
  template,
  usedBy,
  busy,
  onSave,
  onRemove,
}: {
  template: StudySectionTemplate
  usedBy: number
  busy: boolean
  onSave: (next: StudySectionTemplate) => void
  onRemove: () => void
}) {
  const [working, setWorking] = useState(template)
  const [confirming, setConfirming] = useState(false)

  const unsaved = sectionTemplateChanged(working, template)

  return (
    <Panel
      id={`studysection-template-${template.id}`}
      title={template.title.length > 0 ? template.title : 'Untitled section'}
      meta={
        <span className="flex items-center gap-2">
          <span
            className={`text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded border ${
              SECTION_KIND_BADGE[template.kind]
            }`}
          >
            {SECTION_KIND_LABEL[template.kind]}
          </span>
          {usedBy > 0 && (
            <span>
              on {usedBy} stud{usedBy === 1 ? 'y' : 'ies'}
            </span>
          )}
          {unsaved && <span className="text-amber-400">·</span>}
        </span>
      }
      actions={
        <>
          {/*
            A section a study is still using cannot be deleted, and the control says why
            rather than disappearing: deleting it would leave those studies holding prose
            with no editor behind it. Take it off the studies first.
          */}
          <button
            onClick={() => (confirming ? onRemove() : setConfirming(true))}
            disabled={busy || usedBy > 0}
            title={
              usedBy > 0
                ? `${usedBy} stud${usedBy === 1 ? 'y' : 'ies'} still use this section — take it off them first`
                : 'Delete this section'
            }
            className={`text-xs transition-colors disabled:opacity-30 ${
              confirming ? 'text-red-400' : 'text-zinc-600 hover:text-red-400'
            }`}
          >
            {confirming ? 'Really delete?' : 'Delete'}
          </button>
          <button
            onClick={() => onSave(working)}
            disabled={!unsaved || busy}
            className="px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors disabled:opacity-40 disabled:hover:bg-zinc-100"
          >
            {busy ? 'Saving…' : unsaved ? 'Save' : 'Saved'}
          </button>
        </>
      }
    >
      <Editor template={working} onChange={setWorking} usedBy={usedBy} />
    </Panel>
  )
}

/**
 * The fields a section has: its kind, its name, its prompt, and whatever its kind offers.
 *
 * One component for the new one and the stored one, because they are the same job before
 * and after the document exists — two copies would be two places for the options table to
 * drift from `SECTION_KINDS`.
 */
function Editor<T extends NewStudySectionTemplate>({
  template,
  onChange,
  kindEditable = false,
  usedBy,
}: {
  template: T
  onChange: (next: T) => void
  /**
   * Whether the kind can still be changed.
   *
   * Only on a new one. A kind decides which content field a section stores, so changing
   * it on a section in use would leave every study carrying prose under a boards editor
   * — the content is not convertible, and quietly dropping it is not a thing a rename
   * should do. A different kind is a different section.
   */
  kindEditable?: boolean
  usedBy: number
}) {
  const spec = sectionKind(template.kind)

  return (
    <FilterGrid>
      <FilterRow label="Made of" title="What this section holds. The one part that is code.">
        {kindEditable ? (
          SECTION_KINDS.map(entry => (
            <Chip
              key={entry.kind}
              active={template.kind === entry.kind}
              onClick={() =>
                onChange({
                  ...template,
                  kind: entry.kind as StudySectionKind,
                  // the defaults of the kind you just picked, where nothing has been
                  // typed over them yet
                  title: template.title.length === 0 ? entry.title : template.title,
                  hint: template.hint.length === 0 ? entry.prompt : template.hint,
                })
              }
              title={entry.about}
            >
              {entry.label}
            </Chip>
          ))
        ) : (
          <span className="text-xs text-zinc-500" title={spec.about}>
            {spec.label} — {spec.about}
            {usedBy > 0 && ' · a different kind is a different section'}
          </span>
        )}
      </FilterRow>

      <FilterRow label="Called" title="What the panel is called on every study using it.">
        <input
          value={template.title}
          onChange={event => onChange({ ...template, title: event.target.value })}
          placeholder={spec.title}
          className={`${INPUT} w-full sm:max-w-sm`}
        />
      </FilterRow>

      <FilterRow label="Asks for" title="Shown where the section is empty — its own prompt.">
        <input
          value={template.hint}
          onChange={event => onChange({ ...template, hint: event.target.value })}
          placeholder={spec.prompt}
          className={`${INPUT} w-full`}
        />
      </FilterRow>

      {spec.options.includes('placeholder') && (
        <FilterRow label="For instance" title="What the first empty box says.">
          <input
            value={template.placeholder ?? ''}
            onChange={event => onChange({ ...template, placeholder: event.target.value })}
            placeholder="One line of what belongs here"
            className={`${INPUT} w-full`}
          />
        </FilterRow>
      )}

      {spec.options.includes('sides') && (
        <FilterRow label="Sides" title="Two columns, one per side — what a plans section wants.">
          <Chip active={!template.sides} onClick={() => onChange({ ...template, sides: false })}>
            one list
          </Chip>
          <Chip active={Boolean(template.sides)} onClick={() => onChange({ ...template, sides: true })}>
            White and Black
          </Chip>
        </FilterRow>
      )}

      {spec.options.includes('ranks') && (
        <FilterRow label="Ranked" title="Each line filed under main or alternative.">
          <Chip active={!template.ranks} onClick={() => onChange({ ...template, ranks: false })}>
            flat
          </Chip>
          <Chip active={Boolean(template.ranks)} onClick={() => onChange({ ...template, ranks: true })}>
            main and alternative
          </Chip>
        </FilterRow>
      )}

      {spec.options.includes('embed') && (
        <FilterRow
          label="Shown as"
          title="A lichess chapter can be played here. Anything else is a card."
        >
          <Chip active={!template.embed} onClick={() => onChange({ ...template, embed: false })}>
            cards
          </Chip>
          <Chip active={Boolean(template.embed)} onClick={() => onChange({ ...template, embed: true })}>
            boards
          </Chip>
        </FilterRow>
      )}
    </FilterGrid>
  )
}

export default function SectionTemplatesPage() {
  return (
    <PageShell title="Section templates" tab="Sections" wide>
      {user => <TemplatesBody userId={user.uid} />}
    </PageShell>
  )
}
