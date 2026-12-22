'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import Button from '@/components/Button'
import ConfirmDelete from '@/components/ConfirmDelete'
import FormDialog from '@/components/FormDialog'
import { Caption, Field } from '@/components/Label'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import { INPUT } from '@/components/ui'
import Icon from '@/components/ui/Icon'
import { List } from '@/components/ui/Library'
import PageHeader from '@/components/ui/PageHeader'
import Segmented from '@/components/ui/Segmented'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import Tag from '@/components/ui/Tag'
import { useCrumb } from '@/lib/use-crumb'
import {
  deleteSectionTemplate,
  getSectionTemplates,
  getStudies,
  saveSectionTemplate,
  updateSectionTemplate,
} from '@/lib/firestore'
import {
  SECTION_KINDS,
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
  const crumb = useCrumb({ href: '/studies', label: 'Studies' })
  /** The section open in the dialog, as it is being written. */
  const [editing, setEditing] = useState<StudySectionTemplate | null>(null)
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
      setEditing(null)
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
      setEditing(null)
    } catch (caught) {
      setError(errorText(caught, 'Could not delete that section.'))
    } finally {
      setBusy(null)
    }
  }

  if (loadError) {
    return <LoadError message={loadError} onRetry={() => setReload(count => count + 1)} />
  }

  const usedBy = (id: string) => usage.get(id) ?? 0
  const stored = templates?.find(entry => entry.id === editing?.id) ?? null

  return (
    <>
      <PageHeader
        title="Study sections"
        crumb={crumb}
        sub="What a study can be made of. Rewording a section rewords it on every study that has it."
        actions={
          <Button icon="plus" onClick={() => setDraft(newSectionTemplate('prose', Date.now()))}>
            New section
          </Button>
        }
      />

      {error && !draft && !editing && <Notice tone="bad">{error}</Notice>}

      <FormDialog
        open={draft !== null}
        onClose={() => setDraft(null)}
        title="New section"
        submit="Add section"
        busy={busy === 'new'}
        disabled={!draft || draft.title.trim().length === 0}
        error={error}
        onSubmit={create}
      >
        {draft && <Editor template={draft} onChange={setDraft} kindEditable />}
      </FormDialog>

      <FormDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={stored?.title || 'Edit section'}
        submit="Save"
        busy={editing !== null && busy === editing.id}
        disabled={!editing || !stored || !sectionTemplateChanged(editing, stored)}
        error={error}
        onSubmit={() => editing && save(editing)}
      >
        {editing && (
          <>
            <Editor template={editing} onChange={setEditing} />
            {/* a section in use cannot go: its studies would hold prose with no editor behind it */}
            <div className="border-t border-line pt-4 flex items-center gap-3 flex-wrap">
              <ConfirmDelete
                label="Delete section"
                ask={`Delete ${stored?.title || 'this section'}?`}
                warning="No study uses it. This cannot be undone."
                disabled={busy !== null || usedBy(editing.id) > 0}
                onConfirm={() => remove(editing.id)}
              />
              {usedBy(editing.id) > 0 && (
                <span className="text-sm text-ink-3">
                  On {studyCount(usedBy(editing.id))}. Take it off them first.
                </span>
              )}
            </div>
          </>
        )}
      </FormDialog>

      {templates === null ? (
        <Skeleton rows={6} />
      ) : templates.length === 0 ? (
        /* offered rather than written on first load: nobody pressed anything */
        <EmptyState
          title="No sections yet"
          action={
            <Button onClick={addStarterSet} busy={busy === 'starter'} busyLabel="Adding…" disabled={busy !== null}>
              Add the usual set
            </Button>
          }
        >
          Make one, or start from the usual set: an overview, boards, plans for both sides, patterns, related studies,
          exercises, model games, openings, your games there, and links.
        </EmptyState>
      ) : (
        <List>
          {templates.map(template => (
            <button
              key={template.id}
              type="button"
              onClick={() => {
                setError(null)
                setEditing(template)
              }}
              className="w-full flex items-center gap-3 px-4 nav:px-5 py-3 text-left hover:bg-raised transition-colors"
            >
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-ink">{template.title}</span>
                  <Tag>{SECTION_KIND_LABEL[template.kind]}</Tag>
                </span>
                {template.hint && <span className="block text-sm text-ink-3">{template.hint}</span>}
              </span>
              <span className="text-sm text-ink-3 shrink-0 max-nav:hidden">
                {usedBy(template.id) > 0 ? `On ${studyCount(usedBy(template.id))}` : 'Not used'}
              </span>
              <Icon name="right" size="w-4 h-4" />
            </button>
          ))}
        </List>
      )}
    </>
  )
}

function studyCount(count: number): string {
  return `${count} ${count === 1 ? 'study' : 'studies'}`
}

/** What a section has: its kind, its name, its prompt, and whatever its kind offers. */
function Editor<T extends NewStudySectionTemplate>({
  template,
  onChange,
  kindEditable = false,
}: {
  template: T
  onChange: (next: T) => void
  /**
   * Only on a new one: the kind decides which field a section stores, so changing it on one
   * in use would leave every study carrying prose under a boards editor.
   */
  kindEditable?: boolean
}) {
  const spec = sectionKind(template.kind)

  return (
    <>
      <Field label="What it holds" hint={spec.about}>
        <select
          value={template.kind}
          disabled={!kindEditable}
          onChange={event => {
            const entry = sectionKind(event.target.value as StudySectionKind)
            // the defaults of the kind you just picked, where nothing was typed over them
            onChange({
              ...template,
              kind: entry.kind,
              title: ['', spec.title].includes(template.title) ? entry.title : template.title,
              hint: ['', spec.prompt].includes(template.hint) ? entry.prompt : template.hint,
            })
          }}
          className={INPUT}
        >
          {SECTION_KINDS.map(entry => (
            <option key={entry.kind} value={entry.kind}>
              {entry.label}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Name">
        <input
          value={template.title}
          onChange={event => onChange({ ...template, title: event.target.value })}
          placeholder={spec.title}
          className={INPUT}
        />
      </Field>

      <Field label="What to write in it" hint="Shown while the section is empty.">
        <input
          value={template.hint}
          onChange={event => onChange({ ...template, hint: event.target.value })}
          placeholder={spec.prompt}
          className={INPUT}
        />
      </Field>

      {spec.options.includes('placeholder') && (
        <Field label="Example" hint="Shown in its first empty box.">
          <input
            value={template.placeholder ?? ''}
            onChange={event => onChange({ ...template, placeholder: event.target.value })}
            className={INPUT}
          />
        </Field>
      )}

      {spec.options.includes('sides') && (
        <Choice
          label="Sides"
          value={Boolean(template.sides)}
          off="One list"
          on="White and Black"
          onChange={sides => onChange({ ...template, sides })}
        />
      )}
      {spec.options.includes('ranks') && (
        <Choice
          label="Lines"
          value={Boolean(template.ranks)}
          off="All together"
          on="Main and alternative"
          onChange={ranks => onChange({ ...template, ranks })}
        />
      )}
      {spec.options.includes('embed') && (
        <Choice
          label="Lichess chapters"
          value={Boolean(template.embed)}
          off="A link"
          on="A board on the page"
          onChange={embed => onChange({ ...template, embed })}
        />
      )}
    </>
  )
}

function Choice({
  label,
  value,
  off,
  on,
  onChange,
}: {
  label: string
  value: boolean
  off: string
  on: string
  onChange: (next: boolean) => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Caption>{label}</Caption>
      <Segmented
        label={label}
        value={value}
        options={[
          { value: false, label: off },
          { value: true, label: on },
        ]}
        onChange={onChange}
      />
    </div>
  )
}

export default function SectionTemplatesPage() {
  return (
    <PageShell title="Study sections" tab="Sections" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={6} />}>
          <TemplatesBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
