'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { FilterFrame, FilterGrid } from '@/components/FilterPanel'
import TagFilterRows from '@/components/TagFilterRows'
import PageShell, { LoadError, Spinner, errorText } from '@/components/PageShell'
import StarToggle from '@/components/StarToggle'
import { getGuides, getTagGroups, saveGuide, setGuideStarred } from '@/lib/firestore'
import { playLabel } from '@/lib/board'
import { readAbout } from '@/lib/drill'
import { exerciseTitle, guideProgress, toPlay } from '@/lib/exercise'
import { carriesTag } from '@/lib/mistakes'
import type { ExerciseGuide } from '@/types/chess'
import { INPUT } from '@/components/ui'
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
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    () =>
      // the vocabulary too, which is what names the tags the chips are drawn from
      Promise.all([getGuides(userId), getTagGroups(userId)])
        .then(([loaded]) => {
          setGuides(loaded)
          setLoadError(null)
        })
        .catch(caught => setLoadError(errorText(caught, 'Could not load your guides.'))),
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
      setError(errorText(caught, 'Could not star that guide.'))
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
      setError(errorText(caught, 'Could not save that guide.'))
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

  if (loadError) return <LoadError message={loadError} onRetry={load} />
  if (!guides) return <Spinner />

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <p className="text-sm text-zinc-500 max-w-xl">
          A sheet of positions to solve — a handout, a chapter, a set your coach gave you.
          Paste each diagram in as a FEN, play the answer out on the board and write down
          what each move is for.
        </p>
        {!adding && (
          <Button
            onClick={() => setAdding(true)}
            className="shrink-0"
          >
            New guide
          </Button>
        )}
      </div>

      {/* the form has its own copy; a star failure happens with the form closed */}
      {error && !adding && <p className="text-xs text-red-400">{error}</p>}

      {adding && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs uppercase tracking-wide text-zinc-500">Name</label>
            <input
              value={name}
              onChange={event => setName(event.target.value)}
              placeholder="Sacrificios simulados"
              className={INPUT}
              autoFocus
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs uppercase tracking-wide text-zinc-500">
              What these are about
            </label>
            <textarea
              value={description}
              onChange={event => setDescription(event.target.value)}
              rows={2}
              placeholder="Sacrifices that look like sacrifices and are not — the material comes straight back."
              className={`${INPUT} resize-y`}
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={create}
              disabled={busy || name.trim().length === 0}
              className="px-4 py-2 text-xs rounded-lg bg-zinc-100 text-zinc-900 font-medium hover:bg-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {busy ? 'Saving…' : 'Create'}
            </button>
            <button
              onClick={() => setAdding(false)}
              className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
            >
              Cancel
            </button>
            {error && <span className="text-xs text-red-400">{error}</span>}
          </div>
        </div>
      )}

      {(about.length > 0 || tagged.some(tags => tags.length > 0)) && (
        <FilterFrame
          id="guides-tags"
          title="Find by tag"
          icon="search"
          subtitle={`${about.length > 0 ? `${found.length} of ` : ''}${exercises.length} exercises`}
          onReset={about.length > 0 ? () => setAbout([]) : undefined}
        >
          <FilterGrid>
            <TagFilterRows tagged={tagged} picked={about} onChange={setAbout} noun="exercise" />
          </FilterGrid>
        </FilterFrame>
      )}

      {about.length > 0 ? (
        <div className="flex flex-col gap-2">
          {found.length === 0 && <p className="text-sm text-zinc-600">No exercise carries that.</p>}
          {found.map(({ guide, exercise, index }) => (
            <Link
              key={`${guide.id}:${exercise.id}`}
              href={`/guides/${guide.id}${search}&open=${encodeURIComponent(exercise.id)}`}
              className="flex items-baseline gap-x-3 gap-y-1 flex-wrap px-4 py-3 bg-zinc-900 border border-zinc-800 rounded-xl hover:border-zinc-700 transition-colors"
            >
              <span className="text-sm font-medium text-zinc-100">{exerciseTitle(exercise, index)}</span>
              <span className="text-xs text-zinc-500">{playLabel(toPlay(exercise))}</span>
              {exercise.solved && <span className="text-xs text-emerald-400">solved</span>}
              <span className="text-xs text-zinc-600 ml-auto">{guide.name}</span>
            </Link>
          ))}
        </div>
      ) : guides.length === 0 && !adding ? (
        <p className="text-sm text-zinc-600">
          No guides yet. The first one is a name and a line about what it trains.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {guides.map(guide => {
            const progress = guideProgress(guide)

            return (
              /*
                The star sits beside the link rather than inside it: a button within an
                anchor is a press that has to cancel the navigation it is already part of,
                and the row is the thing you open.
              */
              <div
                key={guide.id}
                className="flex items-start gap-3 px-4 py-3 bg-zinc-900 border border-zinc-800 rounded-xl hover:border-zinc-700 transition-colors"
              >
                <Link href={`/guides/${guide.id}`} className="flex flex-col gap-1 min-w-0 flex-1">
                  <div className="flex items-baseline gap-3 flex-wrap">
                    <span className="text-sm font-medium text-zinc-100">{guide.name}</span>
                    <span className="text-xs text-zinc-500">
                      {progress.total === 0
                        ? 'no positions yet'
                        : `${progress.solved} of ${progress.total} solved`}
                      {progress.attempted > 0 && (
                        <span className="text-zinc-600"> · {progress.attempted} started</span>
                      )}
                    </span>
                  </div>
                  {guide.description.trim().length > 0 && (
                    <span className="text-xs text-zinc-500 line-clamp-2">{guide.description}</span>
                  )}
                </Link>
                <StarToggle
                  on={guide.starred === true}
                  onToggle={() => void star(guide)}
                  label="Star this sheet to drill it on its own"
                  title={
                    guide.starred
                      ? 'Starred — drilled by “from my starred sheets”'
                      : 'Star this sheet to drill it on its own'
                  }
                  size="w-[1.1rem] h-[1.1rem]"
                />
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default function GuidesPage() {
  return (
    <PageShell title="Exercise guides" tab="Guides">{user => <GuidesBody userId={user.uid} />}</PageShell>
  )
}
