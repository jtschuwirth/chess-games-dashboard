'use client'

import { Suspense, useEffect, useMemo, useState, type ComponentProps } from 'react'
import Button from '@/components/Button'
import ConfirmDelete from '@/components/ConfirmDelete'
import DragHandle from '@/components/DragHandle'
import FormDialog from '@/components/FormDialog'
import { Field, Label } from '@/components/Label'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import { INPUT, TEXTAREA } from '@/components/ui'
import Icon from '@/components/ui/Icon'
import { List } from '@/components/ui/Library'
import PageHeader from '@/components/ui/PageHeader'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import Tag from '@/components/ui/Tag'
import { useCrumb } from '@/lib/use-crumb'
import {
  deleteMoveStep,
  getDailyGames,
  getMoveSteps,
  saveMoveStep,
  updateMoveStep,
} from '@/lib/firestore'
import {
  MOVE_STEP_KIND,
  MOVE_STEP_KINDS,
  MOVE_STEP_WHEN,
  MOVE_STEP_WHENS,
  STARTER_STEPS,
  moveStepBody,
  moveStepChanged,
  newMoveStep,
  newStepPoint,
  sortSteps,
  stepTitle,
} from '@/lib/daily'
import { moveIdTo } from '@/lib/reorder'
import { LIFTED, useReorder } from '@/lib/use-reorder'
import type { DailyGame, MoveStep, NewMoveStep } from '@/types/chess'


/**
 * The move loop, as documents you edit.
 *
 * This is the screen the daily section turns on. The loop was a table in code — four
 * passes of named steps with their prompts and checklists — and it was rewritten three
 * times in as many months, each time as a deploy for a matter of procedure: Aagaard's
 * three questions became Silman's, which became Azel Chua's five points, and the
 * burger's four steps became three. None of that is code.
 *
 * So a step is a document: what it is called, what it asks for, the checklist under it,
 * which group it reads under and where it sits. Read at the point of display and nowhere
 * else, so rewording one rewords it on the form, on the method card and in the
 * post-mortem's own vocabulary at once — the section template's bargain, for the same
 * reason.
 *
 * What stays in code is the part that is a different box and a different reading — the
 * four kinds — and the two branches: book, and the gate.
 */
function StepsBody({ userId }: { userId: string }) {
  /** The loop as the server last confirmed it, which is what "unsaved" is measured against. */
  const [stored, setStored] = useState<MoveStep[] | null>(null)
  /** The loop as it stands on screen: every edit, and the order it is in. */
  const [working, setWorking] = useState<MoveStep[]>([])
  const [games, setGames] = useState<DailyGame[]>([])
  const crumb = useCrumb({ href: '/daily', label: 'Daily games' })
  const [draft, setDraft] = useState<NewMoveStep | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let live = true

    /*
      The games are read beside the steps, and they are what makes a delete honest: a
      move filed under a step is filed by its id, so removing the step leaves those
      filings naming nothing the tally can count. The ✕ says how many that is — the tag
      maintainer's rule, for what is at stake.
    */
    Promise.all([getMoveSteps(userId), getDailyGames(userId)])
      .then(([loadedSteps, loadedGames]) => {
        if (!live) return
        const ordered = sortSteps(loadedSteps)
        setStored(ordered)
        setWorking(ordered)
        setGames(loadedGames)
        setLoadError(null)
      })
      .catch(caught => {
        if (!live) return
        setLoadError(errorText(caught, 'Could not load your loop.'))
      })

    return () => {
      live = false
    }
  }, [userId, reload])

  /** How many moves are filed under each step, and how many wrote an answer under it. */
  const usage = useMemo(() => {
    const counts = new Map<string, number>()
    for (const game of games) {
      for (const log of Object.values(game.logs)) {
        const ids = new Set<string>(Object.keys(log.answers))
        if (log.failed) ids.add(log.failed)
        for (const id of Object.keys(log.verdicts ?? {})) ids.add(id)
        for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
      }
    }
    return counts
  }, [games])

  const baseline = useMemo(
    () => new Map((stored ?? []).map(step => [step.id, step])),
    [stored],
  )

  /**
   * What is still only on this screen.
   *
   * Derived against the baseline rather than held as a flag, the exercise sheet's lesson:
   * a flag can only say something was touched, so dragging a step down and back up again
   * would leave the loop claiming an unsaved order with nothing to save.
   */
  const changedSteps = working.filter(step => {
    const saved = baseline.get(step.id)
    return !saved || contentChanged(step, saved)
  })
  const orderChanged =
    working.map(step => step.id).join('|') !== (stored ?? []).map(step => step.id).join('|')
  const unsaved = orderChanged || changedSteps.length > 0
  const untitled = working.some(step => step.title.trim().length === 0)

  useEffect(() => {
    if (!unsaved) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  /**
   * The order is the list's, and it waits for Save loop.
   *
   * Dragging used to write both documents it swapped on the spot, which left no way to
   * tell a move that had reached the server from one still in flight. Now a drop changes
   * the screen and nothing else, and the order goes over the wire with every other change
   * when you press the button.
   */
  const reorder = useReorder(
    working.map(step => step.id),
    (id, to) => setWorking(current => moveIdTo(current, id, to)),
  )

  /** Where a new step goes: after everything already written. */
  const nextOrder = working.reduce(
    (top, step, index) => Math.max(top, step.order + 1, index + 1),
    0,
  )

  async function create() {
    if (!draft || draft.title.trim().length === 0) return

    setBusy('new')
    setError(null)
    try {
      const id = await saveMoveStep(userId, draft)
      const step = { ...moveStepBody(draft), id }
      setStored(current => [...(current ?? []), step])
      setWorking(current => [...current, step])
      setDraft(null)
    } catch (caught) {
      setError(errorText(caught, 'Could not save that step.'))
    } finally {
      setBusy(null)
    }
  }

  async function addStarterSet() {
    setBusy('starter')
    setError(null)
    try {
      // one at a time, in order, because a batch would stamp them all the same
      // millisecond and `createdAt` is what breaks a tie on `order`
      const added: MoveStep[] = []
      for (const [index, starter] of STARTER_STEPS.entries()) {
        const body: NewMoveStep = { ...starter, createdAt: Date.now() + index }
        const id = await saveMoveStep(userId, body)
        added.push({ ...moveStepBody(body), id })
      }
      setStored(current => sortSteps([...(current ?? []), ...added]))
      setWorking(current => sortSteps([...current, ...added]))
    } catch (caught) {
      setError(errorText(caught, 'Could not add the method.'))
    } finally {
      setBusy(null)
    }
  }

  /**
   * One step's own fields, and not its place in the loop.
   *
   * The order it is written with is the **server's**, so saving a step you have also
   * dragged leaves the drag waiting for Save loop — one button does one thing, and the
   * step's button is about the step.
   */
  async function saveStep(stepId: string) {
    const step = working.find(entry => entry.id === stepId)
    const saved = baseline.get(stepId)
    if (!step || !saved) return

    const next: MoveStep = { ...step, order: saved.order }
    setBusy(stepId)
    setError(null)
    try {
      const savedAt = await updateMoveStep(userId, stepId, next)
      const written = { ...next, ...moveStepBody(next), id: stepId, updatedAt: savedAt }
      setStored(current =>
        (current ?? []).map(entry => (entry.id === stepId ? written : entry)),
      )
    } catch (caught) {
      setError(errorText(caught, 'Could not save that step.'))
    } finally {
      setBusy(null)
    }
  }

  /**
   * Everything on the screen, in the order it is drawn.
   *
   * Each step is given its position as its `order`, and only the documents that differ
   * from the server's copy are written — a loop of twelve where one step moved two places
   * is three writes, not twelve.
   */
  async function saveLoop() {
    if (untitled) return

    const next = working.map((step, index) => ({ ...step, order: index }))
    const writes = next.filter(step => {
      const saved = baseline.get(step.id)
      return !saved || moveStepChanged(step, saved)
    })

    setBusy('all')
    setError(null)
    try {
      const stamps = await Promise.all(
        writes.map(step => updateMoveStep(userId, step.id, step)),
      )
      const written = new Map(
        writes.map((step, index) => [
          step.id,
          { ...step, ...moveStepBody(step), id: step.id, updatedAt: stamps[index] },
        ]),
      )
      const settled = next.map(step => written.get(step.id) ?? step)
      setStored(settled)
      setWorking(settled)
    } catch (caught) {
      setError(errorText(caught, 'Could not save the loop.'))
    } finally {
      setBusy(null)
    }
  }

  function discard() {
    setWorking(stored ?? [])
    setError(null)
  }

  async function remove(stepId: string) {
    setBusy(stepId)
    setError(null)
    try {
      await deleteMoveStep(userId, stepId)
      setStored(current => (current ?? []).filter(entry => entry.id !== stepId))
      setWorking(current => current.filter(entry => entry.id !== stepId))
    } catch (caught) {
      setError(errorText(caught, 'Could not delete that step.'))
    } finally {
      setBusy(null)
    }
  }

  if (loadError) {
    return <LoadError message={loadError} onRetry={() => setReload(count => count + 1)} />
  }

  const pending = [
    orderChanged ? 'the order' : null,
    changedSteps.length > 0 ? `${changedSteps.length} step${changedSteps.length === 1 ? '' : 's'}` : null,
  ].filter(Boolean)

  return (
    <>
      <PageHeader
        title="Your steps"
        crumb={crumb}
        sub="What you ask yourself before each move, in order. Rewording a step rewords it on every game."
        actions={
          <>
            <Button
              kind="default"
              icon="plus"
              onClick={() => setDraft(newMoveStep('text', nextOrder, Date.now()))}
            >
              New step
            </Button>
            {working.length > 0 && (
              <Button onClick={saveLoop} disabled={!unsaved || busy !== null || untitled} busy={busy === 'all'}>
                Save changes
              </Button>
            )}
          </>
        }
      />

      {error && !draft && <Notice tone="bad">{error}</Notice>}
      {unsaved && (
        <Notice
          tone="warn"
          action={
            <Button kind="default" size="sm" onClick={discard} disabled={busy !== null}>
              Discard
            </Button>
          }
        >
          Not saved: {pending.join(' and ')}.{untitled && ' Every step needs a question first.'}
        </Notice>
      )}

      <FormDialog
        open={draft !== null}
        onClose={() => setDraft(null)}
        title="New step"
        submit="Add step"
        busy={busy === 'new'}
        disabled={!draft || draft.title.trim().length === 0}
        error={error}
        onSubmit={create}
      >
        {draft && <Editor step={draft} onChange={setDraft} />}
      </FormDialog>

      {stored === null ? (
        <Skeleton rows={6} />
      ) : working.length === 0 ? (
        /* offered rather than written on first load: nobody pressed anything */
        <EmptyState
          title="No steps yet"
          action={
            <Button onClick={addStarterSet} busy={busy === 'starter'} busyLabel="Adding…" disabled={busy !== null}>
              Start from the method
            </Button>
          }
        >
          Write your own, or start from the method the app comes with and change it: your preparation, threats and
          candidates, five points for a quiet position, and a last check.
        </EmptyState>
      ) : (
        <List>
          {reorder
            .arrange(working, step => step.id)
            .map((step, index) => {
              const saved = baseline.get(step.id)
              return (
                <div
                  key={step.id}
                  {...reorder.item(step.id)}
                  className={reorder.dragging === step.id ? `${LIFTED} bg-surface` : ''}
                >
                  <StepRow
                    step={step}
                    position={index + 1}
                    moved={saved !== undefined && (stored ?? []).indexOf(saved) !== working.indexOf(step)}
                    unsaved={!saved || contentChanged(step, saved)}
                    usedBy={usage.get(step.id) ?? 0}
                    busy={busy === step.id || busy === 'all'}
                    handle={reorder.handle(step.id)}
                    onChange={next =>
                      setWorking(current =>
                        current.map(entry => (entry.id === step.id ? { ...next, id: step.id } : entry)),
                      )
                    }
                    onSave={() => saveStep(step.id)}
                    onRemove={() => remove(step.id)}
                  />
                </div>
              )
            })}
        </List>
      )}
    </>
  )
}

/** Whether a step's own fields differ, leaving its place in the loop out of it. */
function contentChanged(a: MoveStep, b: MoveStep): boolean {
  return moveStepChanged({ ...a, order: 0 }, { ...b, order: 0 })
}

/**
 * One step, edited where it is read. The working copy lives on the page, because Save
 * changes has to reach every step at once; the row's own Save writes just this one.
 */
function StepRow({
  step,
  position,
  moved,
  unsaved,
  usedBy,
  busy,
  handle,
  onChange,
  onSave,
  onRemove,
}: {
  step: MoveStep
  position: number
  moved: boolean
  unsaved: boolean
  usedBy: number
  busy: boolean
  handle: ComponentProps<typeof DragHandle>
  onChange: (next: NewMoveStep) => void
  onSave: () => void
  onRemove: () => void
}) {
  const [open, setOpen] = useState(false)

  return (
    <div>
      <div className="flex items-center gap-3 px-5 max-nav:px-4 py-3">
        <DragHandle {...handle} aria-label={`Move ${stepTitle(step)}`} />
        <button type="button" onClick={() => setOpen(on => !on)} aria-expanded={open} className="flex-1 min-w-0 text-left">
          <span className="block text-base font-medium text-ink">
            {position}. {stepTitle(step)}
          </span>
          <span className="block text-sm text-ink-3">
            {[step.group, MOVE_STEP_KIND[step.kind].label, MOVE_STEP_WHEN[step.when], usedBy > 0 && `used on ${usedBy} moves`]
              .filter(Boolean)
              .join(', ')}
          </span>
        </button>
        {unsaved ? <Tag tone="warn">Not saved</Tag> : moved && <Tag tone="warn">Moved</Tag>}
        <Icon name={open ? 'up' : 'down'} className="text-ink-3" />
      </div>

      {open && (
        <div className="px-5 max-nav:px-4 pt-1 pb-5 flex flex-col gap-4">
          <Editor step={step} onChange={onChange} />
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              kind="default"
              onClick={onSave}
              disabled={!unsaved || busy || step.title.trim().length === 0}
              busy={busy}
            >
              Save this step
            </Button>
            <ConfirmDelete
              onConfirm={onRemove}
              disabled={busy}
              label="Delete step"
              ask={`Delete ${stepTitle(step)}?`}
              warning={
                usedBy > 0
                  ? `${usedBy} move${usedBy === 1 ? '' : 's'} wrote something under it. That stays on the games but is no longer shown.`
                  : 'Nothing is written under it.'
              }
            />
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * The fields of a step. Its kind can be changed while in use: what moves wrote is kept by
 * step id, so switching back finds it where it was.
 */
function Editor({ step, onChange }: { step: NewMoveStep; onChange: (next: NewMoveStep) => void }) {
  return (
    <div className="flex flex-col gap-4">
      <Field label="Question">
        <input
          value={step.title}
          onChange={event => onChange({ ...step, title: event.target.value })}
          placeholder="What are the threats?"
          className={INPUT}
        />
      </Field>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Kind of answer" hint={`${MOVE_STEP_KIND[step.kind].about}.`}>
          <select
            value={step.kind}
            onChange={event => {
              const kind = event.target.value as MoveStep['kind']
              onChange({ ...step, kind, ...(kind === 'chips' && !step.points ? { points: [] } : {}) })
            }}
            className={INPUT}
          >
            {MOVE_STEP_KINDS.map(kind => (
              <option key={kind} value={kind}>
                {MOVE_STEP_KIND[kind].label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="When it is asked">
          <select
            value={step.when}
            onChange={event => onChange({ ...step, when: event.target.value as MoveStep['when'] })}
            className={INPUT}
          >
            {MOVE_STEP_WHENS.map(when => (
              <option key={when} value={when}>
                {MOVE_STEP_WHEN[when][0].toUpperCase() + MOVE_STEP_WHEN[when].slice(1)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Hint inside the box">
          <input
            value={step.prompt}
            onChange={event => onChange({ ...step, prompt: event.target.value })}
            className={INPUT}
          />
        </Field>
        <Field label="Group" hint="Steps next to each other with the same group read under one heading.">
          <input
            value={step.group ?? ''}
            onChange={event => onChange({ ...step, group: event.target.value })}
            className={INPUT}
          />
        </Field>
      </div>
      <Field label="Checklist" hint="One per line.">
        <textarea
          value={(step.checklist ?? []).join('\n')}
          onChange={event => onChange({ ...step, checklist: event.target.value.split('\n') })}
          rows={4}
          className={TEXTAREA}
        />
      </Field>

      {step.kind === 'chips' && (
        <div className="flex flex-col gap-2">
          <Label>Points, most important first</Label>
          {/* a verdict is stored against the point's id, so rewording one keeps them */}
          {(step.points ?? []).map(point => (
            <div key={point.id} className="flex items-center gap-1.5">
              <input
                value={point.label}
                aria-label="Point"
                onChange={event =>
                  onChange({
                    ...step,
                    points: (step.points ?? []).map(entry =>
                      entry.id === point.id ? { ...entry, label: event.target.value } : entry,
                    ),
                  })
                }
                placeholder="King safety"
                className={`${INPUT} flex-1 min-w-0`}
              />
              <Button
                kind="quiet"
                icon="trash"
                aria-label={`Remove ${point.label || 'this point'}`}
                title="Remove"
                onClick={() =>
                  onChange({ ...step, points: (step.points ?? []).filter(entry => entry.id !== point.id) })
                }
              />
            </div>
          ))}
          <Button
            kind="default"
            size="sm"
            icon="plus"
            className="self-start"
            onClick={() => onChange({ ...step, points: [...(step.points ?? []), newStepPoint()] })}
          >
            Add a point
          </Button>
        </div>
      )}
    </div>
  )
}

export default function MoveStepsPage() {
  return (
    <PageShell title="Your steps" tab="Steps" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={6} />}>
          <StepsBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
