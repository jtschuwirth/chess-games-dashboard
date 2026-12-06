'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import BackLink from '@/components/BackLink'
import Chip from '@/components/Chip'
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
  const [steps, setSteps] = useState<MoveStep[] | null>(null)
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
        setSteps(loadedSteps)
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

  /** Where a new step goes: after everything already written. */
  const nextOrder = (steps ?? []).reduce((top, step) => Math.max(top, step.order + 1), 0)

  async function create() {
    if (!draft || draft.title.trim().length === 0) return

    setBusy('new')
    setError(null)
    try {
      const id = await saveMoveStep(userId, draft)
      setSteps(current => sortSteps([...(current ?? []), { ...moveStepBody(draft), id }]))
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
      setSteps(current => sortSteps([...(current ?? []), ...added]))
    } catch (caught) {
      setError(errorText(caught, 'Could not add the method.'))
    } finally {
      setBusy(null)
    }
  }

  async function save(step: MoveStep) {
    setBusy(step.id)
    setError(null)
    try {
      const savedAt = await updateMoveStep(userId, step.id, step)
      setSteps(current =>
        sortSteps(
          (current ?? []).map(entry =>
            entry.id === step.id ? { ...step, updatedAt: savedAt } : entry,
          ),
        ),
      )
    } catch (caught) {
      setError(errorText(caught, 'Could not save that step.'))
    } finally {
      setBusy(null)
    }
  }

  async function remove(stepId: string) {
    setBusy(stepId)
    setError(null)
    try {
      await deleteMoveStep(userId, stepId)
      setSteps(current => (current ?? []).filter(entry => entry.id !== stepId))
    } catch (caught) {
      setError(errorText(caught, 'Could not delete that step.'))
    } finally {
      setBusy(null)
    }
  }

  /**
   * One step moved up or down the loop.
   *
   * Found **by id, never by the index the render captured**: two presses land in one
   * React batch and the second would otherwise swap against the list as it was drawn
   * rather than as it is — `moveExercise`'s trap, one screen along. Both documents are
   * written, since `order` is what the loop is read in.
   */
  async function reorder(stepId: string, by: -1 | 1) {
    const ordered = sortSteps(steps ?? [])
    const at = ordered.findIndex(step => step.id === stepId)
    const other = ordered[at + by]
    if (at === -1 || !other) return

    const step = ordered[at]
    const swapped = [
      { ...step, order: other.order },
      { ...other, order: step.order },
    ]
    // if the two share an order, nothing would move: give them their own
    if (step.order === other.order) {
      swapped[0].order = step.order + by
    }

    setBusy(stepId)
    setError(null)
    try {
      await Promise.all(swapped.map(entry => updateMoveStep(userId, entry.id, entry)))
      setSteps(current =>
        sortSteps(
          (current ?? []).map(entry => swapped.find(next => next.id === entry.id) ?? entry),
        ),
      )
    } catch (caught) {
      setError(errorText(caught, 'Could not move that step.'))
    } finally {
      setBusy(null)
    }
  }

  if (loadError) {
    return <LoadError message={loadError} onRetry={() => setReload(count => count + 1)} />
  }

  const ordered = sortSteps(steps ?? [])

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

      {steps === null ? (
        <div className="py-16 flex justify-center">
          <Spinner size="w-6 h-6" />
        </div>
      ) : ordered.length === 0 ? (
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
        ordered.map((step, index) => (
          <StepCard
            /*
              Keyed by when it was last saved, so the card is a fresh one when the stored
              copy moves under it rather than a state sync in an effect — which would
              cascade renders and is what the purity rule forbids.
            */
            key={`${step.id}:${step.updatedAt ?? 0}`}
            step={step}
            position={index + 1}
            first={index === 0}
            last={index === ordered.length - 1}
            usedBy={usage.get(step.id) ?? 0}
            busy={busy === step.id}
            onSave={save}
            onMove={by => reorder(step.id, by)}
            onRemove={() => remove(step.id)}
          />
        ))
      )}

      {ordered.length > 0 && (
        <p className="text-xs text-zinc-600">
          {ordered.length} step{ordered.length === 1 ? '' : 's'} ·{' '}
          <Link href="/daily" className="text-zinc-400 hover:text-zinc-100">
            back to the games
          </Link>
        </p>
      )}
    </div>
  )
}

/**
 * One step, edited where it is read.
 *
 * It holds its own working copy rather than writing through to the list, because a step
 * is saved by a button: the title, the prompt, the checklist and the condition are one
 * change to make together, and a field that saved as you typed would put a half-reworded
 * question in front of you on the next move.
 */
function StepCard({
  step,
  position,
  first,
  last,
  usedBy,
  busy,
  onSave,
  onMove,
  onRemove,
}: {
  step: MoveStep
  position: number
  first: boolean
  last: boolean
  usedBy: number
  busy: boolean
  onSave: (next: MoveStep) => void
  onMove: (by: -1 | 1) => void
  onRemove: () => void
}) {
  const [working, setWorking] = useState(step)
  const [confirming, setConfirming] = useState(false)

  const unsaved = moveStepChanged(working, step)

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
          {unsaved && <span className="text-amber-400">·</span>}
        </span>
      }
      startFolded
      actions={
        <span className="flex items-center gap-1">
          {/* kept in the layout when they cannot be used, or the row would shift under
              the cursor as a step is walked down the loop */}
          <button
            onClick={() => onMove(-1)}
            disabled={first || busy}
            aria-label="Earlier in the loop"
            className="w-6 h-6 flex items-center justify-center text-xs text-zinc-500 hover:text-zinc-100 rounded disabled:opacity-20 transition-colors"
          >
            ↑
          </button>
          <button
            onClick={() => onMove(1)}
            disabled={last || busy}
            aria-label="Later in the loop"
            className="w-6 h-6 flex items-center justify-center text-xs text-zinc-500 hover:text-zinc-100 rounded disabled:opacity-20 transition-colors"
          >
            ↓
          </button>
        </span>
      }
    >
      <Editor step={working} onChange={next => setWorking({ ...next, id: step.id })} />

      <div className="flex items-center gap-3 flex-wrap pt-1">
        <button
          onClick={() => onSave({ ...working, id: step.id })}
          disabled={!unsaved || busy || working.title.trim().length === 0}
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
