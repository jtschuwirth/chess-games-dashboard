'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import ExerciseCard from '@/components/ExerciseCard'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import Button from '@/components/Button'
import { Field, Label } from '@/components/Label'
import Panel from '@/components/Section'
import { UnsavedDot } from '@/components/Unsaved'
import PageHeader from '@/components/ui/PageHeader'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import { useCrumb } from '@/lib/use-crumb'
import { clearDraft, readDraft, writeDraft } from '@/lib/draft'
import {
  MAX_EXERCISES,
  emptyExercise,
  exerciseChanged,
  exerciseHasContent,
  exerciseTitle,
  guideBody,
  guideProgress,
  moveExercise,
} from '@/lib/exercise'
import { deleteGuide, getGuides, getTagGroups, saveExercisePractice, updateGuide } from '@/lib/firestore'
import { readAbout } from '@/lib/drill'
import type { TagGroup } from '@/lib/tags'
import type { ExerciseGuide } from '@/types/chess'
import { INPUT, TEXTAREA } from '@/components/ui'
import ConfirmDelete from '@/components/ConfirmDelete'
import DraftBanner from '@/components/DraftBanner'


function GuideBody({ userId, guideId }: { userId: string; guideId: string }) {
  const router = useRouter()
  const params = useSearchParams()
  // back to the tags you were looking through, when that is how you got here
  const about = readAbout(new URLSearchParams(params.toString()))
  const crumb = useCrumb({
    href: about.length > 0 ? `/guides?${new URLSearchParams({ about: about.join(',') })}` : '/guides',
    label: 'Exercises',
  })
  const [guide, setGuide] = useState<ExerciseGuide | null>(null)
  const [missing, setMissing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Which exercise is on the board. */
  const [openId, setOpenId] = useState<string | null>(() => params.get('open'))
  const [tagGroups, setTagGroups] = useState<TagGroup[]>([])
  /** Beside the guide rather than in it: a draft and a save both replace the guide. */
  const [practice, setPractice] = useState<ExerciseGuide['practice']>()
  /** When this device last wrote a draft, so the page can say what it restored. */
  const [restored, setRestored] = useState<number | null>(null)
  /**
    * The guide as the server last had it.
    *
    * A per-exercise save writes around it: everything the server holds, with the one
    * exercise you pressed Save on replaced. Without a baseline there is nothing to write
    * around — saving one exercise would mean writing the whole working copy under
    * another name, which is just Save guide.
    */
  const [savedGuide, setSavedGuide] = useState<ExerciseGuide | null>(null)
  /** Which exercise is being written right now, so only its own button says so. */
  const [savingId, setSavingId] = useState<string | null>(null)
  const [savedId, setSavedId] = useState<string | null>(null)

  const load = useCallback(
    () =>
      Promise.all([getGuides(userId), getTagGroups(userId)])
        .then(([loaded, groups]) => {
          setTagGroups(groups)
          const found = loaded.find(entry => entry.id === guideId) ?? null
          setMissing(found === null)
          if (!found) return

          /*
           * A draft on this device outranks the server until the server moves past it.
           * It exists only because edits were made and not saved, so it is newer work —
           * unless another device has saved since, in which case restoring it would
           * quietly undo whatever that device did. The same comparison a plan makes.
           */
          const draft = readDraft<ExerciseGuide>(
            'guide',
            userId,
            guideId,
            body => Boolean(body) && Array.isArray((body as ExerciseGuide).exercises),
          )

          // the baseline is always the server's copy, draft or no draft: it is what a
          // per-exercise save writes around, and the draft is by definition not saved
          setSavedGuide(found)
          setPractice(found.practice)
          // the first one still to solve, unless the link named one
          setOpenId(open => open ?? (found.exercises.find(entry => !entry.solved) ?? found.exercises[0])?.id ?? null)

          if (draft && (!found.updatedAt || draft.editedAt >= found.updatedAt)) {
            setGuide({ ...draft.body, id: guideId })
            setRestored(draft.editedAt)
          } else {
            if (draft) clearDraft('guide', userId, guideId)
            setGuide(found)
            setRestored(null)
          }
          setLoadError(null)
        })
        .catch(caught => setLoadError(errorText(caught, 'Could not load that sheet.'))),
    [userId, guideId],
  )

  useEffect(() => {
    load()
  }, [load])

  /*
   * Every edit is a function of the current value, never of a rendered snapshot. Several
   * handlers in one React batch all read the same render, so composing them any other way
   * loses all but the last — the trap the plan page's steppers hit twice.
   */
  const edit = useCallback(
    (update: (current: ExerciseGuide) => ExerciseGuide) => {
      setGuide(current => {
        if (!current) return current
        const next = update(current)
        writeDraft('guide', userId, guideId, next)
        return next
      })
      setSavedId(null)
    },
    [userId, guideId],
  )

  /*
   * Derived rather than a flag. A flag can only say that something was touched, so a
   * word typed and deleted again left the sheet claiming unsaved changes with nothing to
   * save — and once one exercise can be saved on its own, "is there anything left" is a
   * question only a comparison can answer.
   */
  const dirty = useMemo(
    () => guide !== null && JSON.stringify(guideBody(guide)) !== JSON.stringify(savedGuide ? guideBody(savedGuide) : null),
    [guide, savedGuide],
  )

  const changedIds = useMemo(() => {
    if (!guide) return new Set<string>()
    const base = new Map((savedGuide?.exercises ?? []).map(entry => [entry.id, entry]))
    return new Set(
      guide.exercises
        .filter(entry => exerciseChanged(entry, base.get(entry.id)))
        .map(entry => entry.id),
    )
  }, [guide, savedGuide])

  const progress = useMemo(() => (guide ? guideProgress(guide) : null), [guide])

  async function save() {
    if (!guide) return
    setSaving(true)
    setError(null)
    try {
      // the ones you started and left are dropped, the same as an empty pattern example
      const kept = { ...guide, exercises: guide.exercises.filter(exerciseHasContent) }
      await updateGuide(userId, guideId, guideBody(kept))
      clearDraft('guide', userId, guideId)
      setGuide(kept)
      setSavedGuide(kept)
      setRestored(null)
    } catch (caught) {
      setError(errorText(caught, 'Could not save that sheet.'))
    } finally {
      setSaving(false)
    }
  }

  /**
   * Write one exercise and leave the rest of the sheet unsaved.
   *
   * The whole document still goes to Firestore — a guide is one document and an exercise
   * is an entry in its array, so there is nothing smaller to write. What makes this a
   * partial save is *what* is written: the server's own copy with this one exercise
   * replaced, so every other edit on the device stays a draft and nothing you were still
   * in the middle of is committed by a press you made somewhere else.
   *
   * The order is the sheet's rather than the exercise's, so it is taken from the baseline
   * and left alone. An exercise the server has never seen is the one case with no place
   * to go back to, and it is inserted where it sits in the working copy.
   */
  async function saveExercise(id: string) {
    if (!guide || !savedGuide || savingId) return

    const current = guide.exercises.find(entry => entry.id === id)
    if (!current || !exerciseHasContent(current)) return

    setSavingId(id)
    setError(null)
    try {
      const base = savedGuide.exercises
      const at = base.findIndex(entry => entry.id === id)

      let exercises: typeof base
      if (at === -1) {
        const into = Math.min(
          Math.max(guide.exercises.findIndex(entry => entry.id === id), 0),
          base.length,
        )
        exercises = [...base.slice(0, into), current, ...base.slice(into)]
      } else {
        exercises = base.map(entry => (entry.id === id ? current : entry))
      }

      const next = { ...savedGuide, exercises }
      await updateGuide(userId, guideId, guideBody(next))
      setSavedGuide(next)
      setSavedId(id)
    } catch (caught) {
      setError(errorText(caught, 'Could not save that exercise.'))
    } finally {
      setSavingId(null)
    }
  }

  async function remove() {
    setSaving(true)
    try {
      await deleteGuide(userId, guideId)
      clearDraft('guide', userId, guideId)
      router.push('/guides')
    } catch (caught) {
      setError(errorText(caught, 'Could not delete that sheet.'))
      setSaving(false)
    }
  }

  if (loadError) return <LoadError message={loadError} onRetry={load} />
  if (missing) {
    return (
      <EmptyState title="This sheet is gone" action={<Button href="/guides">Back to exercises</Button>}>
        It was deleted, or the link is wrong.
      </EmptyState>
    )
  }
  if (!guide || !progress) return <Skeleton rows={8} />

  const at = Math.max(0, guide.exercises.findIndex(entry => entry.id === openId))
  const current = guide.exercises[at]
  const full = guide.exercises.length >= MAX_EXERCISES

  function add() {
    const next = emptyExercise()
    edit(sheet => ({ ...sheet, exercises: [...sheet.exercises, next] }))
    // opened straight away: you added it to paste a position into it
    setOpenId(next.id)
  }

  return (
    <>
      <PageHeader
        title={guide.name.trim() || 'Untitled sheet'}
        crumb={crumb}
        tags={dirty && <UnsavedDot title="This sheet has changes that are only on this device" />}
        sub={
          progress.total === 0
            ? 'No positions yet.'
            : `${progress.solved} of ${progress.total} solved${progress.attempted > 0 ? `, ${progress.attempted} started` : ''}.`
        }
        actions={
          <>
            <Button kind="default" icon="edit" aria-pressed={editing} onClick={() => setEditing(on => !on)}>
              {editing ? 'Done editing' : 'Edit sheet'}
            </Button>
            {dirty && (
              <Button kind="default" onClick={save} busy={saving}>
                Save all changes
              </Button>
            )}
            {progress.solved > 0 && (
              <Button kind="default" icon="target" href="/learn?drill=exercises">
                Practise solved
              </Button>
            )}
          </>
        }
      />

      {restored !== null && dirty && <DraftBanner at={restored} what="sheet" />}
      {error && <Notice tone="bad">{error}</Notice>}

      {editing ? (
        <Panel title="The sheet">
          <Field label="Name">
            <input
              value={guide.name}
              onChange={event => edit(sheet => ({ ...sheet, name: event.target.value }))}
              className={INPUT}
            />
          </Field>
          <Field label="What it trains">
            <textarea
              value={guide.description}
              onChange={event => edit(sheet => ({ ...sheet, description: event.target.value }))}
              rows={2}
              className={TEXTAREA}
            />
          </Field>
          {guide.exercises.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <Label>Positions</Label>
              <ul className="border border-line rounded-control divide-y divide-line">
                {guide.exercises.map((exercise, index) => (
                  <li key={exercise.id} className="flex items-center gap-1 pl-3 pr-1 py-1">
                    <span className="flex-1 min-w-0 truncate text-sm text-ink">{exerciseTitle(exercise, index)}</span>
                    <Button
                      kind="quiet"
                      icon="up"
                      disabled={index === 0}
                      aria-label="Move up"
                      title="Move up"
                      onClick={() =>
                        edit(sheet => ({ ...sheet, exercises: moveExercise(sheet.exercises, exercise.id, -1) }))
                      }
                    />
                    <Button
                      kind="quiet"
                      icon="down"
                      disabled={index === guide.exercises.length - 1}
                      aria-label="Move down"
                      title="Move down"
                      onClick={() =>
                        edit(sheet => ({ ...sheet, exercises: moveExercise(sheet.exercises, exercise.id, 1) }))
                      }
                    />
                    <ConfirmDelete
                      label={null}
                      title="Remove this position"
                      ask={`Remove ${exerciseTitle(exercise, index)}?`}
                      warning="It goes from the sheet when you save the changes."
                      confirm="Remove"
                      onConfirm={() =>
                        edit(sheet => ({
                          ...sheet,
                          exercises: sheet.exercises.filter(entry => entry.id !== exercise.id),
                        }))
                      }
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ConfirmDelete
            onConfirm={remove}
            disabled={saving}
            label="Delete sheet"
            ask={`Delete ${guide.name.trim() || 'this sheet'}?`}
            warning="Its positions, your solutions and their practice record go with it."
            className="self-start"
          />
        </Panel>
      ) : (
        guide.description.trim().length > 0 && (
          <p className="max-w-[76ch] text-base text-ink-2 whitespace-pre-wrap">{guide.description}</p>
        )
      )}

      {current ? (
        <>
          <nav aria-label="Positions" className="flex gap-2 flex-wrap">
            {guide.exercises.map((exercise, index) => {
              const here = exercise.id === current.id
              const changed = changedIds.has(exercise.id)
              return (
                <button
                  key={exercise.id}
                  type="button"
                  onClick={() => setOpenId(exercise.id)}
                  aria-current={here || undefined}
                  aria-label={`${exerciseTitle(exercise, index)}${exercise.solved ? ', solved' : ''}${changed ? ', not saved' : ''}`}
                  title={exerciseTitle(exercise, index)}
                  className={`relative w-11 h-11 rounded-control border text-sm font-medium transition-colors ${
                    exercise.solved ? 'text-win' : 'text-ink-2 hover:text-ink'
                  } ${
                    here
                      ? 'border-you bg-fill-you'
                      : exercise.solved
                        ? 'border-transparent bg-fill-win-soft'
                        : 'border-line-strong hover:bg-raised'
                  }`}
                >
                  {index + 1}
                  {changed && <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-mistake" />}
                </button>
              )
            })}
            {!full && (
              <Button kind="default" icon="plus" onClick={add} className="h-11!">
                Add a position
              </Button>
            )}
          </nav>

          <ExerciseCard
            key={current.id}
            userId={userId}
            guide={guide}
            exercise={current}
            index={at}
            onChange={next =>
              edit(sheet => ({
                ...sheet,
                exercises: sheet.exercises.map(entry => (entry.id === next.id ? next : entry)),
              }))
            }
            onSave={() => saveExercise(current.id)}
            saving={savingId === current.id}
            unsaved={changedIds.has(current.id)}
            justSaved={savedId === current.id}
            tagGroups={tagGroups}
            practice={practice}
            onPlayed={played => {
              setPractice(games => ({ ...games, [String(played.at)]: played }))
              return saveExercisePractice(userId, guideId, played)
            }}
          />
        </>
      ) : (
        <EmptyState
          title="No positions yet"
          action={
            <Button icon="plus" onClick={add}>
              Add a position
            </Button>
          }
        >
          Paste one in as a FEN and solve it on the board.
        </EmptyState>
      )}
    </>
  )
}

export default function GuidePage() {
  const params = useParams<{ id: string }>()

  return (
    <PageShell title="Exercise sheet" tab="Exercises" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={8} />}>
          <GuideBody key={params.id} userId={user.uid} guideId={params.id} />
        </Suspense>
      )}
    </PageShell>
  )
}
