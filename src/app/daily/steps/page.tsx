'use client'

import { useEffect, useMemo, useState, type ComponentProps } from 'react'
import Link from 'next/link'
import BackLink from '@/components/BackLink'
import Chip from '@/components/Chip'
import DragHandle from '@/components/DragHandle'
import { FilterGrid, FilterRow } from '@/components/FilterPanel'
import PageShell, { LoadError, Spinner, errorText } from '@/components/PageShell'
import Panel from '@/components/Section'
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

const INPUT =
  'bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-600 placeholder:text-zinc-600'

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
  const [adding, setAdding] = useState(false)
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
      setAdding(false)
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
    changedSteps.length > 0
      ? `${changedSteps.length} step${changedSteps.length === 1 ? '' : 's'}`
      : null,
  ].filter(Boolean)

  const saveBar = working.length > 0 && (
    <div className="flex items-center gap-3 flex-wrap">
      <button
        onClick={saveLoop}
        disabled={!unsaved || busy !== null || untitled}
        className="px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors disabled:opacity-40"
      >
        {busy === 'all' ? 'Saving…' : 'Save loop'}
      </button>
      {unsaved ? (
        <>
          <span className="text-xs text-amber-400">
            Unsaved: {pending.join(' and ')}
            {untitled && ' — every step needs a question first'}
          </span>
          <button
            onClick={discard}
            disabled={busy !== null}
            className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors disabled:opacity-40"
          >
            Discard
          </button>
        </>
      ) : (
        <span className="text-xs text-zinc-500">Everything is saved</span>
      )}
    </div>
  )

  return (
    <div className="flex flex-col gap-4">
      <BackLink fallback={{ href: '/daily', label: 'Daily games' }} />

      <div className="flex items-start justify-between gap-3 flex-wrap">
        <p className="text-sm text-zinc-500 max-w-xl">
          The loop, step by step, in the order it is asked. The form on a move asks these
          and nothing else, and a step reworded here is reworded on every game already
          played through it.
        </p>
        {!adding && (
          <button
            onClick={() => {
              setAdding(true)
              setDraft(newMoveStep('text', nextOrder, Date.now()))
            }}
            className="px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors shrink-0"
          >
            New step
          </button>
        )}
      </div>

      {saveBar}

      {adding && draft && (
        <Panel id="movesteps-new" title="A new step">
          <Editor step={draft} onChange={setDraft} kindEditable />
          {error && <p className="text-xs text-red-400">{error}</p>}
          <div className="flex items-center gap-3">
            <button
              onClick={create}
              disabled={busy !== null || draft.title.trim().length === 0}
              className="px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors disabled:opacity-40"
            >
              {busy === 'new' ? 'Saving…' : 'Add the step'}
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

      {stored === null ? (
        <div className="py-16 flex justify-center">
          <Spinner size="w-6 h-6" />
        </div>
      ) : working.length === 0 ? (
        /*
          The method as it stood when the loop became documents, offered rather than
          written on first load: seeding somebody's own collection unasked is a write
          nobody pressed, and it is a starting point rather than the answer — which is
          the whole reason these are documents now.
        */
        <div className="py-12 flex flex-col items-center gap-4 text-center">
          <p className="text-sm text-zinc-500 max-w-md">
            No loop yet. Write the steps one at a time, or start from the method the app
            shipped with — the book pass, Azel Chua&rsquo;s burger in three steps, his
            five evaluation points for a quiet position, and the commit pass — and change
            it from there.
          </p>
          <button
            onClick={addStarterSet}
            disabled={busy !== null}
            className="px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors disabled:opacity-40"
          >
            {busy === 'starter' ? 'Adding…' : 'Start from that method'}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {reorder.arrange(working, step => step.id).map((step, index) => {
            const saved = baseline.get(step.id)
            return (
              <div
                key={step.id}
                {...reorder.item(step.id)}
                className={reorder.dragging === step.id ? LIFTED : ''}
              >
                <StepCard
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
        </div>
      )}

      {working.length > 0 && (
        <>
          {saveBar}
          <p className="text-xs text-zinc-600">
            {working.length} step{working.length === 1 ? '' : 's'} ·{' '}
            <Link href="/daily" className="text-zinc-400 hover:text-zinc-100">
              back to the games
            </Link>
          </p>
        </>
      )}
    </div>
  )
}

/** Whether a step's own fields differ, leaving its place in the loop out of it. */
function contentChanged(a: MoveStep, b: MoveStep): boolean {
  return moveStepChanged({ ...a, order: 0 }, { ...b, order: 0 })
}

/**
 * One step, edited where it is read.
 *
 * The working copy lives on the page rather than in the card, because Save loop has to
 * reach every step at once; the card's own button still saves just this one. Either way
 * nothing is written as you type — the title, the prompt, the checklist and the condition
 * are one change to make together, and a field that saved as you typed would put a
 * half-reworded question in front of you on the next move.
 */
function StepCard({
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
  const [confirming, setConfirming] = useState(false)

  return (
    <Panel
      id={`movestep-${step.id}`}
      title={`${position}. ${stepTitle(step)}`}
      meta={
        <span className="flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-wide text-zinc-500">
            {MOVE_STEP_KIND[step.kind].label}
          </span>
          <span>{MOVE_STEP_WHEN[step.when]}</span>
          {usedBy > 0 && <span>· on {usedBy} moves</span>}
          {unsaved ? (
            <span className="text-amber-400">· unsaved</span>
          ) : (
            moved && <span className="text-amber-400/70">· moved</span>
          )}
        </span>
      }
      startFolded
      actions={<DragHandle {...handle} aria-label="Drag to move this step" />}
    >
      <Editor step={step} onChange={onChange} />

      <div className="flex items-center gap-3 flex-wrap pt-1">
        <button
          onClick={onSave}
          disabled={!unsaved || busy || step.title.trim().length === 0}
          className="px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors disabled:opacity-40"
        >
          {busy ? 'Saving…' : unsaved ? 'Save the step' : 'Saved'}
        </button>

        {confirming ? (
          <span className="flex items-center gap-2 text-xs">
            <span className="text-zinc-400">
              {usedBy > 0
                ? `${usedBy} move${usedBy === 1 ? '' : 's'} wrote something under it, which stays on the game and stops being drawn.`
                : 'Nothing is written under it.'}
            </span>
            <button
              onClick={onRemove}
              className="text-red-400 hover:text-red-300 transition-colors"
            >
              delete it
            </button>
            <button
              onClick={() => setConfirming(false)}
              className="text-zinc-500 hover:text-zinc-200 transition-colors"
            >
              keep it
            </button>
          </span>
        ) : (
          <button
            onClick={() => setConfirming(true)}
            disabled={busy}
            className="text-xs text-zinc-600 hover:text-red-400 transition-colors"
          >
            ✕ remove
          </button>
        )}
      </div>
    </Panel>
  )
}

/**
 * The fields of a step.
 *
 * The **kind is only editable on a new one**, and that is the same fact a section
 * template states: the kind decides which box is drawn and therefore where the answer is
 * stored, and the stored shapes are not convertible — a step re-filed from the chips to a
 * written answer would leave every verdict already pressed with nothing to draw them. A
 * different kind is a different step.
 */
function Editor({
  step,
  onChange,
  kindEditable = false,
}: {
  step: NewMoveStep
  onChange: (next: NewMoveStep) => void
  kindEditable?: boolean
}) {
  return (
    <div className="flex flex-col gap-3">
      <FilterGrid>
        {kindEditable && (
          <FilterRow label="What it is">
            {MOVE_STEP_KINDS.map(kind => (
              <Chip
                key={kind}
                active={step.kind === kind}
                onClick={() => onChange({ ...newMoveStep(kind, step.order, step.createdAt), ...pick(step), kind })}
                title={MOVE_STEP_KIND[kind].about}
              >
                {MOVE_STEP_KIND[kind].label}
              </Chip>
            ))}
          </FilterRow>
        )}

        <FilterRow label="Asked">
          {MOVE_STEP_WHENS.map(when => (
            <Chip
              key={when}
              active={step.when === when}
              onClick={() => onChange({ ...step, when })}
            >
              {MOVE_STEP_WHEN[when]}
            </Chip>
          ))}
        </FilterRow>
      </FilterGrid>

      {!kindEditable && (
        <p className="text-[11px] text-zinc-600">
          {MOVE_STEP_KIND[step.kind].label} — {MOVE_STEP_KIND[step.kind].about}. A
          different kind is a different step.
        </p>
      )}

      <div className="flex flex-col gap-1.5">
        <label className="text-xs uppercase tracking-wide text-zinc-500">
          The question
        </label>
        <input
          value={step.title}
          onChange={event => onChange({ ...step, title: event.target.value })}
          placeholder="Existing and potential threats"
          className={INPUT}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs uppercase tracking-wide text-zinc-500">
          What goes in the box
        </label>
        <input
          value={step.prompt}
          onChange={event => onChange({ ...step, prompt: event.target.value })}
          placeholder="both sides, one per line: the piece, the square, who is attacking it"
          className={INPUT}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs uppercase tracking-wide text-zinc-500">
          Group
        </label>
        <input
          value={step.group ?? ''}
          onChange={event => onChange({ ...step, group: event.target.value })}
          placeholder="Burger — consecutive steps sharing a name read under one heading"
          className={INPUT}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs uppercase tracking-wide text-zinc-500">
          Checklist, one per line
        </label>
        <textarea
          value={(step.checklist ?? []).join('\n')}
          onChange={event =>
            onChange({ ...step, checklist: event.target.value.split('\n') })
          }
          rows={4}
          placeholder={'hanging — attackers outnumber defenders\nx-ray attacks'}
          className={`${INPUT} resize-y`}
        />
      </div>

      {step.kind === 'chips' && (
        <div className="flex flex-col gap-2">
          <span className="text-xs uppercase tracking-wide text-zinc-500">
            The points judged, highest first
          </span>
          {/*
            A point has an id that does not change and a label that does, the same split
            the tag vocabulary makes: a verdict is stored against the id, so rewording
            "Piece activity" keeps every verdict already pressed on it.
          */}
          {(step.points ?? []).map((point, index) => (
            <div key={point.id} className="flex items-center gap-2">
              <span className="text-xs text-zinc-600 font-mono w-4 shrink-0">
                {index + 1}
              </span>
              <input
                value={point.label}
                onChange={event =>
                  onChange({
                    ...step,
                    points: (step.points ?? []).map(entry =>
                      entry.id === point.id ? { ...entry, label: event.target.value } : entry,
                    ),
                  })
                }
                placeholder="King safety"
                className={`${INPUT} flex-1`}
              />
              <button
                onClick={() =>
                  onChange({
                    ...step,
                    points: (step.points ?? []).filter(entry => entry.id !== point.id),
                  })
                }
                aria-label="Remove this point"
                className="text-xs text-zinc-600 hover:text-red-400 transition-colors"
              >
                ✕
              </button>
            </div>
          ))}
          <button
            onClick={() => onChange({ ...step, points: [...(step.points ?? []), newStepPoint()] })}
            className="self-start text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
          >
            + a point
          </button>
        </div>
      )}
    </div>
  )
}

/** The fields a step keeps when its kind changes under it, on a new step. */
function pick(step: NewMoveStep): Partial<NewMoveStep> {
  return {
    title: step.title,
    prompt: step.prompt,
    when: step.when,
    ...(step.group === undefined ? {} : { group: step.group }),
    ...(step.checklist === undefined ? {} : { checklist: step.checklist }),
  }
}

export default function MoveStepsPage() {
  return (
    <PageShell title="The move loop" tab="Loop" wide>
      {user => <StepsBody userId={user.uid} />}
    </PageShell>
  )
}
