'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import BackLink from '@/components/BackLink'
import PageShell, { LoadError, Spinner, errorText } from '@/components/PageShell'
import Panel from '@/components/Section'
import { getStudies, getStudyTags, removeStudyTagEverywhere, saveStudyTags } from '@/lib/firestore'
import {
  MAX_STUDY_TAGS,
  adoptStudyTag,
  newStudyTagId,
  studyTagUsage,
  studyTagsChanged,
  unfiledStudyTags,
  STUDY_TAG_COLORS,
  STUDY_TAG_PILL,
  STUDY_TAG_SWATCH,
  type StudyTag,
} from '@/lib/study-tags'
import type { StudyRecord } from '@/types/chess'

const INPUT =
  'bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-600 placeholder:text-zinc-600'

/**
 * The words a study can be filed under, as a list you maintain.
 *
 * The same screen the section templates are, asking the other half of the question: a
 * template says what a study is *made of*, a tag says what it is *about*. Tags were free
 * text, with the vocabulary read off the studies themselves — so a word was added by being
 * typed, and `isolani` and `isolated pawn` typed a month apart were two rows of the finder
 * describing one thing. A count is only worth narrowing by if the words hold still.
 *
 * A tag is an **id that cannot change and a name that can**, so renaming one renames it on
 * every study already carrying it with nothing rewritten. Removing one is the mirror image
 * and genuinely destructive, which is why nothing here — not the vocabulary, not one study
 * — is written until Save, and why the ✕ says how many studies it would take the tag off.
 */
function StudyTagsBody({ userId }: { userId: string }) {
  const [stored, setStored] = useState<StudyTag[] | null>(null)
  const [working, setWorking] = useState<StudyTag[]>([])
  const [studies, setStudies] = useState<StudyRecord[]>([])
  const [draft, setDraft] = useState('')
  /** The tag whose colours are open, one at a time. */
  const [picking, setPicking] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let live = true

    /*
      The studies are read beside the vocabulary, and they are what makes a removal
      honest: the ✕ counts the studies it would strip the tag from, and the words already
      on a study with no entry in the list are what this screen is mostly here to adopt.
      Both fresh — a vocabulary written on one device and read on another is the plans
      lesson, and the review maintainer reads its games for the same reason.
    */
    Promise.all([getStudyTags(userId), getStudies(userId)])
      .then(([tags, loaded]) => {
        if (!live) return
        setStored(tags)
        setWorking(tags)
        setStudies(loaded)
        setLoadError(null)
      })
      .catch(caught => {
        if (!live) return
        setLoadError(errorText(caught, 'Could not load your tags.'))
      })

    return () => {
      live = false
    }
  }, [userId, reload])

  const usage = useMemo(() => studyTagUsage(studies), [studies])
  const unfiled = useMemo(() => unfiledStudyTags(studies, working), [studies, working])

  /** Entries the stored list has and this one does not: what Save will cascade. */
  const removed = useMemo(
    () => (stored ?? []).filter(tag => !working.some(entry => entry.id === tag.id)),
    [stored, working],
  )

  const unsaved = stored !== null && studyTagsChanged(working, stored)

  function add() {
    const name = draft.trim()
    if (name.length === 0) return
    setDraft('')
    // the id is minted rather than spelled out of the name, so a rename orphans nothing
    setWorking(current =>
      current.length >= MAX_STUDY_TAGS ? current : [...current, { id: newStudyTagId(), name }],
    )
  }

  /** Find by id, never by the index the render captured: two presses land in one batch. */
  function move(id: string, by: number) {
    setWorking(current => {
      const from = current.findIndex(tag => tag.id === id)
      const to = from + by
      if (from < 0 || to < 0 || to >= current.length) return current
      const next = [...current]
      const [tag] = next.splice(from, 1)
      next.splice(to, 0, tag)
      return next
    })
  }

  async function save() {
    if (!stored) return

    setBusy(true)
    setError(null)
    try {
      // the cascade first: a vocabulary saved without it would offer one list while the
      // studies carried another, and the word would be unreachable from this screen
      for (const tag of removed) {
        if ((usage.get(tag.id) ?? 0) > 0) {
          await removeStudyTagEverywhere(userId, studies, tag.id)
        }
      }
      const next = await saveStudyTags(userId, working)
      setStored(next)
      setWorking(next)
      // so the counts and the unfiled list are what is stored rather than what was read
      if (removed.length > 0) setStudies(await getStudies(userId))
    } catch (caught) {
      setError(errorText(caught, 'Could not save your tags — your changes are still here.'))
    } finally {
      setBusy(false)
    }
  }

  if (loadError) {
    return <LoadError message={loadError} onRetry={() => setReload(count => count + 1)} />
  }

  return (
    <div className="flex flex-col gap-4">
      <BackLink fallback={{ href: '/studies', label: 'All studies' }} />

      <p className="text-sm text-zinc-500 max-w-xl">
        What a study can be about. These are the tags the study form offers and the finder narrows
        by — rename one and it is renamed on every study already carrying it.
      </p>

      {stored === null ? (
        <div className="py-16 flex justify-center">
          <Spinner size="w-6 h-6" />
        </div>
      ) : (
        <>
          <Panel
            id="studytags-list"
            title="Your tags"
            meta={
              <span className="flex items-center gap-2">
                <span>
                  {working.length} tag{working.length === 1 ? '' : 's'}
                </span>
                {unsaved && <span className="text-amber-400">· unsaved</span>}
              </span>
            }
            actions={
              <button
                onClick={save}
                disabled={!unsaved || busy}
                className="px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors disabled:opacity-40 disabled:hover:bg-zinc-100"
              >
                {busy ? 'Saving…' : unsaved ? 'Save' : 'Saved'}
              </button>
            }
          >
            {working.length === 0 ? (
              <p className="text-sm text-zinc-500">
                Nothing yet. There is no list the app shipped with — what your studies are about is
                yours — so write the first word below, or adopt one already on a study.
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-zinc-800/80">
                {working.map((tag, index) => {
                  const on = usage.get(tag.id) ?? 0
                  const color = tag.color ?? 'zinc'
                  return (
                    <div key={tag.id} className="flex flex-col gap-1.5 py-1.5">
                      <div className="flex items-center gap-2">
                        {/* the pill as it will be drawn, which is also the way into its colours */}
                        <button
                          onClick={() =>
                            setPicking(current => (current === tag.id ? null : tag.id))
                          }
                          title="Choose a colour"
                          aria-expanded={picking === tag.id}
                          className={`shrink-0 text-[11px] px-2 py-0.5 rounded-full border max-w-[9rem] truncate ${STUDY_TAG_PILL[color]}`}
                        >
                          {tag.name.trim() || 'tag'}
                        </button>
                        <input
                          value={tag.name}
                          onChange={event =>
                            setWorking(current =>
                              current.map(entry =>
                                entry.id === tag.id
                                  ? { ...entry, name: event.target.value }
                                  : entry,
                              ),
                            )
                          }
                          aria-label="Tag name"
                          className={`${INPUT} flex-1 min-w-0 py-1.5`}
                        />

                        <span className="text-xs text-zinc-600 w-24 shrink-0 text-right">
                          {on > 0 ? `on ${on} stud${on === 1 ? 'y' : 'ies'}` : 'unused'}
                        </span>

                        {/*
                        The order is the order the chips are offered in, so it is worth
                        changing — and the buttons stay in the layout when they cannot be
                        used, or the row would shift under the cursor as a tag is walked
                        down the list.
                      */}
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => move(tag.id, -1)}
                            disabled={index === 0}
                            title="Earlier in the list"
                            className="text-xs text-zinc-600 hover:text-zinc-200 transition-colors disabled:opacity-20"
                          >
                            ↑
                          </button>
                          <button
                            onClick={() => move(tag.id, 1)}
                            disabled={index === working.length - 1}
                            title="Later in the list"
                            className="text-xs text-zinc-600 hover:text-zinc-200 transition-colors disabled:opacity-20"
                          >
                            ↓
                          </button>
                          <button
                            onClick={() =>
                              setWorking(current => current.filter(entry => entry.id !== tag.id))
                            }
                            title={
                              on > 0
                                ? `Takes this tag off ${on} stud${on === 1 ? 'y' : 'ies'} when you save`
                                : 'Remove this tag'
                            }
                            className="text-xs text-zinc-600 hover:text-red-400 transition-colors px-1"
                          >
                            ✕
                          </button>
                        </div>
                      </div>

                      {picking === tag.id && (
                        <div className="flex items-center gap-1.5 flex-wrap pl-1">
                          {STUDY_TAG_COLORS.map(option => (
                            <button
                              key={option}
                              onClick={() => {
                                setWorking(current =>
                                  current.map(entry => {
                                    if (entry.id !== tag.id) return entry
                                    const next = { ...entry }
                                    // grey is the default and is stored as nothing
                                    if (option === 'zinc') delete next.color
                                    else next.color = option
                                    return next
                                  }),
                                )
                                setPicking(null)
                              }}
                              title={option}
                              aria-label={`Colour ${option}`}
                              className={`w-5 h-5 rounded-full ${STUDY_TAG_SWATCH[option]} ${
                                option === color
                                  ? 'ring-2 ring-offset-2 ring-offset-zinc-900 ring-zinc-100'
                                  : 'opacity-80 hover:opacity-100'
                              }`}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <input
                value={draft}
                onChange={event => setDraft(event.target.value)}
                onKeyDown={event => {
                  if (event.key !== 'Enter') return
                  event.preventDefault()
                  add()
                }}
                placeholder="isolani, repertoire, rook endgame"
                className={`${INPUT} flex-1 min-w-0 py-1.5`}
              />
              <button
                onClick={add}
                disabled={draft.trim().length === 0 || working.length >= MAX_STUDY_TAGS}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-800 text-zinc-300 hover:border-zinc-600 transition-colors disabled:opacity-30"
              >
                Add
              </button>
            </div>

            {/*
              What a save will cost, said before it is pressed rather than discovered
              afterwards: this is the one write here that writing the tag back cannot undo.
            */}
            {removed.length > 0 && (
              <div className="flex flex-col gap-1.5 pt-1">
                {removed.map(tag => {
                  const on = usage.get(tag.id) ?? 0
                  return (
                    <p key={tag.id} className="text-xs text-amber-400">
                      <span className="text-zinc-300">{tag.name}</span> will be removed
                      {on > 0 && ` and taken off ${on} stud${on === 1 ? 'y' : 'ies'}`}.{' '}
                      <button
                        onClick={() => setWorking(current => [...current, tag])}
                        className="underline hover:text-amber-200 transition-colors"
                      >
                        keep it
                      </button>
                    </p>
                  )
                })}
              </div>
            )}

            {error && <p className="text-xs text-red-400">{error}</p>}
          </Panel>

          {/*
            Words on a study that the list does not offer: every tag written before this
            screen existed, and every one typed on a study since. Adopting one keeps the
            word as its id, so the studies already carrying it point at the new entry the
            moment it is saved — no migration, and the `?tag=` links stay readable.
          */}
          {unfiled.length > 0 && (
            <Panel
              id="studytags-unfiled"
              title="Not in your vocabulary"
              meta={`${unfiled.length} word${unfiled.length === 1 ? '' : 's'}`}
            >
              <p className="text-sm text-zinc-500">
                These are on studies but not in the list. Adopt the ones worth keeping; remove a
                study&rsquo;s own tag on the study to be rid of the rest.
              </p>
              <div className="flex flex-col divide-y divide-zinc-800/80">
                {unfiled.map(word => {
                  const on = usage.get(word) ?? 0
                  return (
                    <div key={word} className="flex items-center gap-3 py-1.5">
                      <span className="text-sm text-zinc-200 flex-1 min-w-0 truncate">{word}</span>
                      <span className="text-xs text-zinc-600 shrink-0">
                        on {on} stud{on === 1 ? 'y' : 'ies'}
                      </span>
                      <button
                        onClick={() => setWorking(current => adoptStudyTag(current, word))}
                        className="text-xs text-zinc-400 hover:text-zinc-100 transition-colors shrink-0"
                      >
                        Adopt
                      </button>
                    </div>
                  )
                })}
              </div>
            </Panel>
          )}

          <p className="text-xs text-zinc-600">
            <Link href="/studies" className="text-zinc-400 hover:text-zinc-100">
              back to the studies
            </Link>
          </p>
        </>
      )}
    </div>
  )
}

export default function StudyTagsPage() {
  return (
    <PageShell title="Study tags" tab="Tags" wide>
      {user => <StudyTagsBody userId={user.uid} />}
    </PageShell>
  )
}
