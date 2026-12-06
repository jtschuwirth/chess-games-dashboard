'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import BackLink from '@/components/BackLink'
import { LoadError, Spinner, errorText } from '@/components/PageShell'
import Panel from '@/components/Section'
import DragHandle from '@/components/DragHandle'
import { moveIdTo } from '@/lib/reorder'
import { LIFTED, useReorder } from '@/lib/use-reorder'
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

const INPUT =
  'bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-600 placeholder:text-zinc-600'

/**
 * A tag vocabulary as a list you maintain — the studies' at `/studies/tags`, the
 * patterns' at `/patterns/tags`.
 *
 * A tag is an **id that cannot change and a name that can**, so renaming one renames it on
 * everything already carrying it with nothing rewritten. Removing one is the mirror image
 * and genuinely destructive, which is why nothing here — not the vocabulary, not one
 * document — is written until Save, and why the ✕ says how many it would take the tag off.
 *
 * One component for both lists because they are one job: two copies would be two places
 * for the cascade-before-save order, the drag and the colour picker to drift apart.
 */
/**
 * Where a vocabulary and the things filed under it are read and written. Defined once at
 * module level by each page, so it never changes identity and the read runs once.
 */
export interface VocabularySource<T> {
  /** The vocabulary and the things filed under it, read fresh. */
  load: (userId: string) => Promise<[StudyTag[], T[]]>
  /** The things alone, re-read after a removal so the counts are what is stored. */
  loadItems: (userId: string) => Promise<T[]>
  save: (userId: string, tags: StudyTag[]) => Promise<StudyTag[]>
  removeEverywhere: (userId: string, items: T[], tagId: string) => Promise<number>
}

export default function TagVocabularyEditor<T extends { id: string; tags: string[] }>({
  userId,
  source,
  noun,
  back,
  intro,
  empty,
  placeholder,
  unfiledHint,
  panel,
}: {
  userId: string
  source: VocabularySource<T>
  /** What the things are called: `['study', 'studies']`. */
  noun: [string, string]
  back: { href: string; label: string; text: string }
  intro: ReactNode
  empty: ReactNode
  placeholder: string
  unfiledHint: ReactNode
  /** Prefix for the panels' fold ids, so the two maintainers fold independently. */
  panel: string
}) {
  const [stored, setStored] = useState<StudyTag[] | null>(null)
  const [working, setWorking] = useState<StudyTag[]>([])
  const [studies, setStudies] = useState<T[]>([])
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
    source
      .load(userId)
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
  }, [userId, source, reload])

  const count = (n: number) => `${n} ${n === 1 ? noun[0] : noun[1]}`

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
  const reorder = useReorder(
    working.map(tag => tag.id),
    (id, to) => setWorking(current => moveIdTo(current, id, to)),
  )

  async function save() {
    if (!stored) return

    setBusy(true)
    setError(null)
    try {
      // the cascade first: a vocabulary saved without it would offer one list while the
      // studies carried another, and the word would be unreachable from this screen
      for (const tag of removed) {
        if ((usage.get(tag.id) ?? 0) > 0) {
          await source.removeEverywhere(userId, studies, tag.id)
        }
      }
      const next = await source.save(userId, working)
      setStored(next)
      setWorking(next)
      // so the counts and the unfiled list are what is stored rather than what was read
      if (removed.length > 0) setStudies(await source.loadItems(userId))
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
      <BackLink fallback={{ href: back.href, label: back.label }} />

      <p className="text-sm text-zinc-500 max-w-xl">{intro}</p>

      {stored === null ? (
        <div className="py-16 flex justify-center">
          <Spinner size="w-6 h-6" />
        </div>
      ) : (
        <>
          <Panel
            id={`${panel}-list`}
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
              <p className="text-sm text-zinc-500">{empty}</p>
            ) : (
              <div className="flex flex-col divide-y divide-zinc-800/80">
                {reorder
                  .arrange(working, tag => tag.id)
                  .map(tag => {
                    const on = usage.get(tag.id) ?? 0
                    const color = tag.color ?? 'zinc'
                    return (
                      <div
                        key={tag.id}
                        {...reorder.item(tag.id)}
                        className={`flex flex-col gap-1.5 py-1.5 ${
                          reorder.dragging === tag.id ? `${LIFTED} px-2 -mx-2` : ''
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {/* the order is the order the chips are offered in everywhere */}
                          <DragHandle {...reorder.handle(tag.id)} />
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
                            {on > 0 ? `on ${count(on)}` : 'unused'}
                          </span>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={() =>
                                setWorking(current => current.filter(entry => entry.id !== tag.id))
                              }
                              title={
                                on > 0
                                  ? `Takes this tag off ${count(on)} when you save`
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
                placeholder={placeholder}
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
                      {on > 0 && ` and taken off ${count(on)}`}.{' '}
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
              id={`${panel}-unfiled`}
              title="Not in your vocabulary"
              meta={`${unfiled.length} word${unfiled.length === 1 ? '' : 's'}`}
            >
              <p className="text-sm text-zinc-500">{unfiledHint}</p>
              <div className="flex flex-col divide-y divide-zinc-800/80">
                {unfiled.map(word => {
                  const on = usage.get(word) ?? 0
                  return (
                    <div key={word} className="flex items-center gap-3 py-1.5">
                      <span className="text-sm text-zinc-200 flex-1 min-w-0 truncate">{word}</span>
                      <span className="text-xs text-zinc-600 shrink-0">on {count(on)}</span>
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
            <Link href={back.href} className="text-zinc-400 hover:text-zinc-100">
              {back.text}
            </Link>
          </p>
        </>
      )}
    </div>
  )
}
