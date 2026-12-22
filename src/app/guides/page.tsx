'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Chip from '@/components/Chip'
import FormDialog from '@/components/FormDialog'
import { Field } from '@/components/Label'
import Modal from '@/components/Modal'
import TagFilterRows from '@/components/TagFilterRows'
import PageShell, { errorText } from '@/components/PageShell'
import StarToggle from '@/components/StarToggle'
import { getGuides, getTagGroups, saveGuide, setGuideStarred } from '@/lib/firestore'
import { playLabel } from '@/lib/board'
import { readAbout } from '@/lib/drill'
import { exerciseTitle, guideProgress, toPlay } from '@/lib/exercise'
import { carriesTag } from '@/lib/mistakes'
import type { ExerciseGuide } from '@/types/chess'
import { INPUT, TEXTAREA } from '@/components/ui'
import { Progress } from '@/components/ui/Figures'
import Library, { List, ListRow } from '@/components/ui/Library'
import { Skeleton } from '@/components/ui/States'
import Tag from '@/components/ui/Tag'
import Button from '@/components/Button'


function GuidesBody({ userId }: { userId: string }) {
  const searchParams = useSearchParams()
  const [guides, setGuides] = useState<ExerciseGuide[] | null>(null)
  /** The tags to find exercises by, across every sheet. Kept in the address, like any filter. */
  const [about, setAbout] = useState(() => readAbout(new URLSearchParams(searchParams.toString())))
  const search = about.length > 0 ? `?${new URLSearchParams({ about: about.join(',') })}` : ''
  useEffect(() => {
    window.history.replaceState(null, '', window.location.pathname + search)
  }, [search])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')
  const [starred, setStarred] = useState(false)
  const [going, setGoing] = useState(false)
  /** Whether the dialog to find exercises by tag is open. */
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    () =>
      // the vocabulary too, which is what names the tags the chips are drawn from
      Promise.all([getGuides(userId), getTagGroups(userId)])
        .then(([loaded]) => {
          setGuides(loaded)
          setLoadError(null)
        })
        .catch(caught => setLoadError(errorText(caught, 'Could not load your sheets.'))),
    [userId],
  )

  useEffect(() => {
    load()
  }, [load])

  /**
   * The star saves at once and on its own, like the pattern form's opening links: it is
   * one field, it is the only thing on this page that writes, and a sheet starred on a
   * phone has to be starred when the laptop opens `/learn`. The list is updated in place
   * rather than re-read — a billed read per sheet to learn what was just pressed.
   */
  async function star(guide: ExerciseGuide) {
    const next = !guide.starred
    setGuides(current =>
      (current ?? []).map(entry => (entry.id === guide.id ? { ...entry, starred: next } : entry)),
    )
    try {
      await setGuideStarred(userId, guide.id, next)
    } catch (caught) {
      setError(errorText(caught, 'Could not star that sheet.'))
      setGuides(current =>
        (current ?? []).map(entry =>
          entry.id === guide.id ? { ...entry, starred: !next } : entry,
        ),
      )
    }
  }

  async function create() {
    if (name.trim().length === 0) return
    setBusy(true)
    setError(null)
    try {
      await saveGuide(userId, {
        name: name.trim(),
        description: description.trim(),
        exercises: [],
        // stamped on the press rather than in a render, which the purity rule forbids
        createdAt: Date.now(),
      })
      setName('')
      setDescription('')
      setAdding(false)
      await load()
    } catch (caught) {
      setError(errorText(caught, 'Could not save that sheet.'))
    } finally {
      setBusy(false)
    }
  }

  const exercises = useMemo(
    () =>
      (guides ?? []).flatMap(guide =>
        guide.exercises.map((exercise, index) => ({ guide, exercise, index, tags: exercise.tags ?? [] })),
      ),
    [guides],
  )
  const tagged = useMemo(() => exercises.map(entry => entry.tags), [exercises])
  const found = exercises.filter(entry => carriesTag(entry.tags, about))

  const needle = text.trim().toLowerCase()
  const has = (words: string) => words.toLowerCase().includes(needle)
  const sheets = (guides ?? []).filter(guide => {
    const { solved, attempted, total } = guideProgress(guide)
    if (starred && !guide.starred) return false
    if (going && !(solved + attempted > 0 && solved < total)) return false
    return (
      has(guide.name) ||
      has(guide.description) ||
      guide.exercises.some((exercise, index) => has(exerciseTitle(exercise, index)))
    )
  })
  const shownExercises = found.filter(
    ({ guide, exercise, index }) => has(guide.name) || has(exerciseTitle(exercise, index)),
  )
  const count = (test: (guide: ExerciseGuide) => boolean) => (guides ?? []).filter(test).length
  const goingCount = count(guide => {
    const { solved, attempted, total } = guideProgress(guide)
    return solved + attempted > 0 && solved < total
  })
  const starredCount = count(guide => guide.starred === true)
  const hasTags = about.length > 0 || tagged.some(tags => tags.length > 0)

  return (
    <Library
      title="Exercises"
      sub="Sheets of positions to solve on a board."
      actions={
        <Button icon="plus" onClick={() => setAdding(true)}>
          New sheet
        </Button>
      }
      search={{ value: text, onChange: setText, placeholder: 'Sheet or exercise' }}
      filters={
        <>
          <Chip active={starred} disabled={!starred && starredCount === 0} count={starredCount} onClick={() => setStarred(on => !on)}>
            Starred
          </Chip>
          <Chip active={going} disabled={!going && goingCount === 0} count={goingCount} onClick={() => setGoing(on => !on)}>
            In progress
          </Chip>
          {hasTags && (
            <Chip active={about.length > 0} onClick={() => setPicking(true)}>
              {about.length > 0 ? `Tags, ${about.length}` : 'Tags'}
            </Chip>
          )}
        </>
      }
      error={adding ? null : (loadError ?? error)}
      onRetry={load}
      loading={guides === null}
      count={guides?.length ?? 0}
      shown={about.length > 0 ? shownExercises.length : sheets.length}
      onClear={() => {
        setText('')
        setStarred(false)
        setGoing(false)
        setAbout([])
      }}
      empty={{ title: 'No sheets yet', text: 'Make one from a handout, a chapter, or a set your coach gave you.' }}
      before={
        <>
          <FormDialog
            open={adding}
            onClose={() => setAdding(false)}
            title="New sheet"
            submit="Create sheet"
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
                placeholder="Yusupov 13: Double attacks"
                className={INPUT}
              />
            </Field>
            <Field label="What it trains">
              <textarea
                value={description}
                onChange={event => setDescription(event.target.value)}
                rows={2}
                placeholder="Sacrifices that give the material straight back"
                className={TEXTAREA}
              />
            </Field>
          </FormDialog>
          <Modal open={picking} onClose={() => setPicking(false)} title="Exercises by tag" width="40rem">
            <div className="p-5 flex flex-col gap-4">
              <TagFilterRows tagged={tagged} picked={about} onChange={setAbout} noun="exercise" />
            </div>
            <div className="sticky bottom-0 flex items-center gap-2 px-5 py-3.5 bg-surface border-t border-line">
              <Button kind="quiet" disabled={about.length === 0} onClick={() => setAbout([])}>
                Clear
              </Button>
              <Button className="ml-auto" onClick={() => setPicking(false)}>
                {about.length > 0 ? `Show ${found.length} exercise${found.length === 1 ? '' : 's'}` : 'Done'}
              </Button>
            </div>
          </Modal>
        </>
      }
    >
      <List>
        {about.length > 0
          ? shownExercises.map(({ guide, exercise, index }) => (
              <ListRow
                key={`${guide.id}:${exercise.id}`}
                href={`/guides/${guide.id}${search}&open=${encodeURIComponent(exercise.id)}`}
                title={exerciseTitle(exercise, index)}
                tags={exercise.solved && <Tag tone="win">Solved</Tag>}
                sub={`${playLabel(toPlay(exercise))}, from ${guide.name}`}
              />
            ))
          : sheets.map(guide => {
              const progress = guideProgress(guide)
              return (
                <ListRow
                  key={guide.id}
                  href={`/guides/${guide.id}`}
                  lead={
                    <StarToggle
                      on={guide.starred === true}
                      onToggle={() => void star(guide)}
                      label="Star this sheet to drill it on its own"
                    />
                  }
                  title={guide.name}
                  sub={guide.description}
                >
                  {progress.total === 0 ? (
                    <span className="text-sm text-ink-3 whitespace-nowrap">No positions yet</span>
                  ) : (
                    <Progress done={progress.solved} total={progress.total} />
                  )}
                </ListRow>
              )
            })}
      </List>
    </Library>
  )
}

export default function GuidesPage() {
  return (
    <PageShell title="Exercises" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={8} />}>
          <GuidesBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
