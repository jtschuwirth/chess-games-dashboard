'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import MoveLinks from '@/components/MoveLinks'
import { LoadError, Spinner, errorText } from '@/components/PageShell'
import { getGames, getGuides, getTagGroups, removeTagsEverywhere, saveTagGroups, tagFootprint } from '@/lib/firestore'
import { unfiledTags } from '@/lib/review'
import {
  ADOPTED_GROUP,
  MAX_TAG_GROUPS,
  newTagId,
  tagIds,
  withTagLinks,
  type Tag,
  type TagGroup,
} from '@/lib/tags'
import type { ExerciseGuide, GameRecord } from '@/types/chess'
import { INPUT_SM as INPUT } from '@/components/ui'
import ConfirmDelete from '@/components/ConfirmDelete'

/**
 * Where the tag vocabulary is kept.
 *
 * The review form used to take any word typed into it, which is how `fork` and
 * `italian fork` ended up as two rows of the Mistake database describing one mistake.
 * Adding a tag is a deliberate act now, and this is where it is done.
 *
 * Three things make it safe to edit a list that history already points at:
 *
 * - **A tag's id never changes and its name always can.** Reviews store the id, so
 *   renaming reaches every entry at once with nothing rewritten and nothing to migrate.
 * - **Removing a tag removes it from every review**, which is the only honest reading of
 *   "delete" — a word struck off the list but still being counted would be worse than
 *   leaving it. It cannot be undone by adding the tag back, so it is confirmed against
 *   the number of entries it will touch.
 * - **Moving a tag between groups is free**, because the group is derived at read time
 *   and never stored on a review. Without it the only way to re-file a tag would be to
 *   delete it and lose the entries, which is a trap rather than a feature.
 *
 * Everything is a draft until Save, including the removals: nothing is written — not the
 * vocabulary, not a single review — until the button is pressed.
 */
export default function TagGroupsPanel({ userId }: { userId: string }) {
  const [saved, setSaved] = useState<TagGroup[] | null>(null)
  const [draft, setDraft] = useState<TagGroup[]>([])
  const [games, setGames] = useState<GameRecord[] | null>(null)
  const [guides, setGuides] = useState<ExerciseGuide[]>([])
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(
    () =>
      // the list itself fresh: it is written whole, so saving over a stale copy would lose
      // what another device added
      Promise.all([getTagGroups(userId, { fresh: true }), getGames(userId), getGuides(userId)])
        .then(([groups, loadedGames, loadedGuides]) => {
          setSaved(groups)
          setDraft(groups)
          setGames(loadedGames)
          setGuides(loadedGuides)
          setError(null)
        })
        .catch(caught => setError(errorText(caught, 'Could not load your tags.'))),
    [userId],
  )

  /*
   * The games from this device's copy. Adding, renaming, moving and linking a tag touch no
   * game, so they are not worth a billed read of every one; removing one is, and reads them
   * again below.
   */
  useEffect(() => {
    load()
  }, [load])

  /** Unfiled words marked to be taken off every review on the next Save. */
  const [dropping, setDropping] = useState<string[]>([])

  function edit(next: TagGroup[]) {
    setDraft(next)
    setDone(false)
  }

  const patchTag = (groupId: string, tagId: string, update: (tag: Tag) => Tag) =>
    edit(
      draft.map(group =>
        group.id === groupId
          ? { ...group, tags: group.tags.map(tag => (tag.id === tagId ? update(tag) : tag)) }
          : group,
      ),
    )

  /** Into another group, or with none out of the list altogether. */
  const moveTag = (groupId: string, tag: Tag, to: string | null) =>
    edit(
      draft.map(group =>
        group.id === groupId
          ? { ...group, tags: group.tags.filter(one => one.id !== tag.id) }
          : group.id === to
            ? { ...group, tags: [...group.tags, tag] }
            : group,
      ),
    )

  /*
   * Which tags this save would delete outright.
   *
   * An id present before and absent now. A tag *moved* between groups keeps its id and
   * so is not in here, which is the whole reason moving had to be possible: otherwise
   * re-filing a tag would run the cascade and take the entries with it.
   */
  const removed = useMemo(() => {
    if (!saved) return []
    const keeping = tagIds(draft)
    return [
      ...saved.flatMap(group => group.tags).filter(tag => !keeping.has(tag.id)),
      // an old word has no entry in the list to delete, so it is marked here instead
      ...dropping.filter(id => !keeping.has(id)).map(id => ({ id, name: id })),
    ]
  }, [saved, draft, dropping])

  /*
   * The first removal reads every game fresh, once.
   *
   * It strips the tag from every review carrying it, and a copy missing a game written on
   * another device would leave that one tagged — "deleted everywhere" has to mean
   * everywhere. The count in the warning comes from the same list, and Save waits for it:
   * a number over a destructive button must not be a guess.
   */
  const [checked, setChecked] = useState(false)
  const removing = removed.length > 0
  useEffect(() => {
    if (!removing || checked) return
    Promise.all([getGames(userId, { fresh: true }), getGuides(userId)])
      .then(([fresh, freshGuides]) => {
        setGames(fresh)
        setGuides(freshGuides)
        setChecked(true)
      })
      .catch(caught => setError(errorText(caught, 'Could not read your reviews, so a tag cannot be removed yet.')))
  }, [removing, checked, userId])

  const cost = useMemo(() => {
    if (!games) return { games: 0, entries: 0, exercises: 0 }
    return removed.reduce(
      (total, tag) => {
        const here = tagFootprint(games, guides, tag.id)
        return {
          games: total.games + here.games,
          entries: total.entries + here.entries,
          exercises: total.exercises + here.exercises,
        }
      },
      { games: 0, entries: 0, exercises: 0 },
    )
  }, [games, guides, removed])

  /** Tags written on your reviews that the draft does not offer. */
  const unfiled = useMemo(
    () => (games ? unfiledTags(games, draft) : []),
    [games, draft],
  )

  async function save() {
    setSaving(true)
    setError(null)
    try {
      /*
       * The reviews first, and only against a list that actually arrived.
       *
       * A vocabulary saved before the cascade ran would describe a state that does not
       * exist yet, and a failure between the two would leave the tag counted but
       * unlisted. Refusing without the games is the same care one level up: stripping a
       * tag from a list that is missing a game would report "removed everywhere" while
       * leaving it on that one.
       */
      if (removed.length > 0 && (!games || !checked)) {
        throw new Error('The reviews have not loaded, so a tag cannot be removed yet.')
      }

      if (removed.length > 0) {
        await removeTagsEverywhere(userId, games ?? [], guides, removed.map(tag => tag.id))
      }

      const next = await saveTagGroups(userId, draft)
      setSaved(next)
      setDraft(next)
      setDropping([])
      setDone(true)
      // the games carry the stripped reviews now, so the footprints have to be re-read
      if (removed.length > 0) {
        setGames(await getGames(userId))
        setGuides(await getGuides(userId))
      }
    } catch (caught) {
      setError(errorText(caught, 'Could not save your tags.'))
    } finally {
      setSaving(false)
    }
  }

  const dirty =
    saved !== null && (JSON.stringify(saved) !== JSON.stringify(draft) || dropping.length > 0)
  const total = draft.reduce((n, group) => n + group.tags.length, 0)

  if (saved === null || games === null) {
    return error ? (
      <LoadError message={error} onRetry={load} />
    ) : (
      <div className="py-16 flex justify-center">
        <Spinner size="w-6 h-6" />
      </div>
    )
  }

  return (
    <>
      <p className="text-sm text-zinc-500 max-w-prose">
        The {total} words your mistakes and exercises are tagged with. Link a tag to a study
        or a pattern and it is one press away wherever the tag is used.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
        {draft.map((group, groupIndex) => (
          <div
            key={group.id}
            className="flex flex-col gap-2 bg-zinc-900 border border-zinc-800 rounded-xl p-4"
          >
            <div className="flex items-center gap-2">
              <input
                value={group.name}
                onChange={event =>
                  edit(
                    draft.map((entry, index) =>
                      index === groupIndex ? { ...entry, name: event.target.value } : entry,
                    ),
                  )
                }
                aria-label="Group name"
                className={`${INPUT} flex-1 uppercase tracking-wide`}
              />
              <ConfirmDelete
                onConfirm={() => edit(draft.filter((_, index) => index !== groupIndex))}
                label="✕"
                ask="Really remove?"
                title="Remove this group"
                warning="Removes the group and every tag in it."
                className="shrink-0"
              />
            </div>

            <div className="flex flex-col gap-1">
              {group.tags.map(tag => (
                <TagRow
                  key={tag.id}
                  userId={userId}
                  tag={tag}
                  group={group}
                  groups={draft}
                  footprint={tagFootprint(games, guides, tag.id)}
                  onChange={update => patchTag(group.id, tag.id, update)}
                  onMove={to => moveTag(group.id, tag, to)}
                />
              ))}
            </div>

            <AddTag
              onAdd={name =>
                edit(
                  draft.map((entry, index) =>
                    index === groupIndex
                      ? { ...entry, tags: [...entry.tags, { id: newTagId(), name }] }
                      : entry,
                  ),
                )
              }
            />
          </div>
        ))}
      </div>

      {draft.length < MAX_TAG_GROUPS && (
        <button
          type="button"
          onClick={() => edit([...draft, { id: newTagId(), name: 'New group', tags: [] }])}
          className="self-start text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
        >
          + Add a group
        </button>
      )}

      {/*
        Tags sitting on reviews that the vocabulary does not offer. Everything written
        by hand before there was a vocabulary lands here, which is how it gets in
        without the app's own seed carrying one person's words.
      */}
      {unfiled.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-zinc-800 pt-4">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-xs uppercase tracking-wide text-zinc-500">
              Written on your reviews, not in your list
            </span>
            <button
              type="button"
              onClick={() => {
                const adopted = unfiled.map(entry => ({ id: entry.tag, name: entry.tag }))
                const at = draft.findIndex(group => group.name === ADOPTED_GROUP)
                edit(
                  at >= 0
                    ? draft.map((group, index) =>
                        index === at ? { ...group, tags: [...group.tags, ...adopted] } : group,
                      )
                    : [...draft, { id: newTagId(), name: ADOPTED_GROUP, tags: adopted }],
                )
              }}
              className="text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              Add all to {ADOPTED_GROUP}
            </button>
          </div>
          <div className="flex flex-col gap-1">
            {unfiled.map(entry => {
              const gone = dropping.includes(entry.tag)
              return (
              <div key={entry.tag} className="flex items-center gap-2 text-xs">
                <span className={`truncate ${gone ? 'text-zinc-600 line-through' : 'text-zinc-300'}`}>
                  {entry.tag}
                </span>
                {/* the games carrying it, to clear it by hand where it was wrong */}
                <Link
                  href={`/dashboard?tag=${encodeURIComponent(entry.tag)}`}
                  className="text-zinc-500 hover:text-zinc-200 underline decoration-zinc-700 shrink-0"
                >
                  {entry.count} {entry.count === 1 ? 'entry' : 'entries'}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setDropping(current =>
                      gone ? current.filter(id => id !== entry.tag) : [...current, entry.tag],
                    )
                    setDone(false)
                  }}
                  title={gone ? 'Keep it' : 'Take it off every review on Save'}
                  className={`shrink-0 ${gone ? 'text-zinc-400 hover:text-zinc-100' : 'text-zinc-600 hover:text-red-400'}`}
                >
                  {gone ? 'undo' : 'remove'}
                </button>
                <select
                  value=""
                  onChange={event => {
                    const to = Number(event.target.value)
                    if (!Number.isInteger(to)) return
                    edit(
                      draft.map((group, index) =>
                        index === to
                          ? {
                              ...group,
                              tags: [...group.tags, { id: entry.tag, name: entry.tag }],
                            }
                          : group,
                      ),
                    )
                  }}
                  aria-label={`Add ${entry.tag} to a group`}
                  className="ml-auto bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-xs text-zinc-500 outline-none focus:border-zinc-600"
                >
                  <option value="">add to…</option>
                  {draft.map((group, index) => (
                    <option key={group.id} value={index}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </div>
              )
            })}
          </div>
        </div>
      )}

      {removed.length > 0 && (
        <p className="text-xs text-red-400/90 max-w-prose">
          Saving removes {removed.length === 1 ? '' : removed.length + ' tags: '}
          {removed.map(tag => tag.name).join(', ')}
          {onWhat(cost)
            ? ` — and takes ${removed.length === 1 ? 'it' : 'them'} off ${onWhat(cost)}. That cannot be undone.`
            : `, which ${removed.length === 1 ? 'is' : 'are'} on nothing.`}
        </p>
      )}

      {/* the list is longer than the window, and Save has to be in reach from any of it */}
      <div className="sticky bottom-0 z-10 -mx-4 px-4 py-3 bg-zinc-950 border-t border-zinc-800 flex items-center gap-3 flex-wrap">
        <button
          type="button"
          onClick={save}
          disabled={saving || !dirty || (removing && !checked)}
          className="px-4 py-2 text-xs rounded-lg bg-zinc-100 text-zinc-900 font-medium hover:bg-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {saving ? 'Saving…' : 'Save tags'}
        </button>
        {done && <span className="text-xs text-emerald-400">Saved</span>}
        {dirty && !saving && (
          <button
            type="button"
            onClick={() => {
              setDraft(saved)
              setDropping([])
              setDone(false)
            }}
            className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
          >
            Discard changes
          </button>
        )}
        {error && <span className="text-xs text-red-400">{error}</span>}
      </div>
    </>
  )
}

/** One tag: its name, what to study for it, the group it is in, and a way to be rid of it. */
function TagRow({
  userId,
  tag,
  group,
  groups,
  footprint,
  onChange,
  onMove,
}: {
  userId: string
  tag: Tag
  group: TagGroup
  groups: TagGroup[]
  footprint: ReturnType<typeof tagFootprint>
  onChange: (update: (tag: Tag) => Tag) => void
  onMove: (groupId: string | null) => void
}) {
  const [linking, setLinking] = useState(false)
  const on = onWhat(footprint)
  const links = (tag.studyIds?.length ?? 0) + (tag.patternIds?.length ?? 0)

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1.5">
        <input
          value={tag.name}
          onChange={event => onChange(current => ({ ...current, name: event.target.value }))}
          aria-label={`Tag: ${tag.name}`}
          className={`${INPUT} flex-1 min-w-0`}
        />

        <button
          type="button"
          onClick={() => setLinking(current => !current)}
          aria-expanded={linking}
          title="The studies and patterns to go to for this tag"
          className={`shrink-0 rounded-lg border px-2 py-1.5 text-xs transition-colors ${
            links > 0
              ? 'border-zinc-600 text-zinc-200 hover:border-zinc-400'
              : 'border-zinc-800 text-zinc-500 hover:text-zinc-200 hover:border-zinc-600'
          }`}
        >
          {links > 0 ? `${links} ${links === 1 ? 'link' : 'links'}` : '+ link'}
        </button>

        {/*
          The group is derived at read time and never stored on a review, so moving a tag
          costs nothing and loses nothing. Drawn as an icon: a select this narrow would show
          one truncated letter of the group's name.
        */}
        <select
          value=""
          onChange={event => onMove(event.target.value)}
          aria-label={`Move ${tag.name} to another group`}
          className="w-11 bg-zinc-950 border border-zinc-800 rounded-lg pl-1.5 py-1.5 text-xs text-zinc-500 outline-none focus:border-zinc-600 shrink-0"
          title={`In ${group.name} — pick another group to move it`}
        >
          <option value="" disabled>
            ⇄
          </option>
          {groups
            .filter(entry => entry.id !== group.id)
            .map(entry => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
        </select>

        <ConfirmDelete
          onConfirm={() => onMove(null)}
          label="✕"
          ask={on ? `Remove from ${footprint.entries + footprint.exercises}?` : 'Remove?'}
          title={`Remove this tag — it is on ${on || 'nothing'}`}
          className="shrink-0"
        />
      </div>

      {linking && (
        <div className="border-l-2 border-zinc-700 pl-3 py-1 mb-2">
          <MoveLinks
            userId={userId}
            patternIds={tag.patternIds ?? []}
            studyIds={tag.studyIds ?? []}
            startOpen
            onChange={next => onChange(current => withTagLinks(current, next))}
          />
        </div>
      )}
    </div>
  )
}

/** What a tag is on, in words, or nothing at all. */
function onWhat({ games, entries, exercises }: ReturnType<typeof tagFootprint>): string {
  const some = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
  return [
    entries > 0 && `${some(entries, 'entry', 'entries')} in ${some(games, 'game', 'games')}`,
    exercises > 0 && some(exercises, 'exercise', 'exercises'),
  ]
    .filter(Boolean)
    .join(' and ')
}

/** One box that adds a tag and clears itself, so a group can be filled out in a run. */
function AddTag({ onAdd }: { onAdd: (name: string) => void }) {
  const [value, setValue] = useState('')

  function commit() {
    const name = value.trim()
    if (name.length === 0) return
    onAdd(name)
    setValue('')
  }

  return (
    <input
      value={value}
      onChange={event => setValue(event.target.value)}
      onKeyDown={event => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        commit()
      }}
      onBlur={commit}
      placeholder="add a tag and press Enter"
      className={`${INPUT} w-full`}
    />
  )
}
