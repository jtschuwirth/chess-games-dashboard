'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import MoveLinks from '@/components/MoveLinks'
import DragHandle from '@/components/DragHandle'
import { LoadError, errorText } from '@/components/PageShell'
import { getVocabulary, saveVocabulary } from '@/lib/firestore'
import { moveIdTo } from '@/lib/reorder'
import { LIFTED, useReorder } from '@/lib/use-reorder'
import type { TagSource } from '@/lib/tag-sources'
import {
  ADOPTED_GROUP,
  MAX_TAG_GROUPS,
  TAG_COLORS,
  TAG_PILL,
  TAG_SWATCH,
  newTagId,
  tagIds,
  withTagLinks,
  type Tag,
  type TagGroup,
} from '@/lib/tags'
import { INPUT_SM as INPUT, LINK } from '@/components/ui'
import Button from '@/components/Button'
import Panel from '@/components/Section'
import { Notice, Skeleton } from '@/components/ui/States'
import ConfirmDelete from '@/components/ConfirmDelete'

/**
 * Where a tag vocabulary is kept — every kind of tag, one tab of `/tags` each.
 *
 * Three things make it safe to edit a list that history already points at:
 *
 * - **A tag's id never changes and its name always can.** What is tagged stores the id,
 *   so renaming reaches every one at once with nothing rewritten.
 * - **Removing a tag removes it from everything carrying it**, which is the only honest
 *   reading of "delete" — so it is confirmed against what it will touch.
 * - **Moving a tag between groups is free**, because the group is derived at read time
 *   and never stored on what is tagged.
 *
 * Everything is a draft until Save, including the removals.
 */
export default function TagGroupsPanel<T>({
  userId,
  source,
}: {
  userId: string
  source: TagSource<T>
}) {
  const [saved, setSaved] = useState<TagGroup[] | null>(null)
  const [draft, setDraft] = useState<TagGroup[]>([])
  const [items, setItems] = useState<T | null>(null)
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { kind } = source

  /** Whether anything is unsaved, read by the server's late answer and never by a render. */
  const editing = useRef(false)

  /*
   * The device's copy first and the server's behind it, as every other page reads: the
   * list draws at once, and a newer one from another device replaces it only while
   * nothing has been edited — a baseline that changed under an edit is the wrong kind of
   * fresh. The counts arrive when what is tagged does, and a removal still reads that
   * fresh before it cascades.
   */
  const load = useCallback(() => {
    let live = true
    getVocabulary(userId, kind, {
      onFresh: fresh => {
        if (!live || editing.current) return
        setSaved(fresh)
        setDraft(fresh)
      },
    })
      .then(groups => {
        if (!live) return
        setSaved(groups)
        setDraft(groups)
        setError(null)
      })
      .catch(caught => live && setError(errorText(caught, 'Could not load your tags.')))
    source
      .loadItems(userId, false, fresh => live && setItems(fresh))
      .then(loaded => live && setItems(loaded))
      .catch(caught => live && setError(errorText(caught, 'Could not read what is tagged.')))
    return () => {
      live = false
    }
  }, [userId, kind, source])

  useEffect(() => load(), [load])

  /** Unfiled words marked to be taken off everything on the next Save. */
  const [dropping, setDropping] = useState<string[]>([])

  function edit(next: TagGroup[]) {
    setDraft(next)
    setDone(false)
  }

  const patchGroup = (groupId: string, update: (group: TagGroup) => TagGroup) =>
    edit(draft.map(group => (group.id === groupId ? update(group) : group)))

  const patchTag = (groupId: string, tagId: string, update: (tag: Tag) => Tag) =>
    patchGroup(groupId, group => ({
      ...group,
      tags: group.tags.map(tag => (tag.id === tagId ? update(tag) : tag)),
    }))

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

  /** An id present before and absent now; a tag moved between groups keeps its id. */
  const removed = useMemo(() => {
    if (!saved) return []
    const keeping = tagIds(draft)
    return [
      ...saved.flatMap(group => group.tags).filter(tag => !keeping.has(tag.id)),
      ...dropping.filter(id => !keeping.has(id)).map(id => ({ id, name: id })),
    ]
  }, [saved, draft, dropping])

  /*
   * The first removal reads what is tagged fresh, once: a copy missing something written
   * on another device would leave that one tagged, and the warning's count comes from it.
   */
  const [checked, setChecked] = useState(false)
  const removing = removed.length > 0
  useEffect(() => {
    if (!removing || checked) return
    source
      .loadItems(userId, true)
      .then(fresh => {
        setItems(fresh)
        setChecked(true)
      })
      .catch(caught => setError(errorText(caught, 'Could not read what is tagged, so a tag cannot be removed yet.')))
  }, [removing, checked, userId, source])

  const unfiled = useMemo(() => (items ? source.unfiled(items, draft) : []), [items, draft, source])

  async function save() {
    setSaving(true)
    setError(null)
    try {
      // what is tagged first: a vocabulary saved before the cascade would describe a
      // state that does not exist yet
      if (removed.length > 0 && (!items || !checked)) {
        throw new Error('What is tagged has not loaded, so a tag cannot be removed yet.')
      }
      if (removed.length > 0 && items) {
        await source.removeEverywhere(userId, items, removed.map(tag => tag.id))
      }

      const next = await saveVocabulary(userId, kind, draft)
      setSaved(next)
      setDraft(next)
      setDropping([])
      setDone(true)
      if (removed.length > 0) setItems(await source.loadItems(userId, false))
    } catch (caught) {
      setError(errorText(caught, 'Could not save your tags.'))
    } finally {
      setSaving(false)
    }
  }

  const dirty =
    saved !== null && (JSON.stringify(saved) !== JSON.stringify(draft) || dropping.length > 0)
  useEffect(() => {
    editing.current = dirty
  }, [dirty])

  if (saved === null) {
    return error ? (
      <LoadError message={error} onRetry={() => load()} />
    ) : (
      <Skeleton />
    )
  }

  // blank until what is tagged has arrived
  const footprint = (id: string) => (items ? source.footprint(items, id) : { count: 0, text: '' })

  return (
    <>
      <div className="flex items-center gap-4 flex-wrap">
        <p className="flex-1 min-w-60 text-ink-2">{source.intro}</p>
        <Button
          kind="default"
          icon="plus"
          disabled={draft.length >= MAX_TAG_GROUPS}
          title={draft.length >= MAX_TAG_GROUPS ? `${MAX_TAG_GROUPS} groups is the most a list can hold` : undefined}
          onClick={() => edit([...draft, { id: newTagId(), name: 'New group', tags: [] }])}
        >
          New group
        </Button>
      </div>

      {draft.map(group => (
        <GroupCard
          key={group.id}
          userId={userId}
          group={group}
          groups={draft}
          source={source}
          footprint={footprint}
          onPatch={update => patchGroup(group.id, update)}
          onPatchTag={(tagId, update) => patchTag(group.id, tagId, update)}
          onMoveTag={(tag, to) => moveTag(group.id, tag, to)}
          onRemove={() => edit(draft.filter(entry => entry.id !== group.id))}
        />
      ))}

      {/* words on what is tagged that the list does not offer: adopted, they keep their id */}
      {unfiled.length > 0 && (
        <Panel
          title="In use, not in your list"
          actions={
            <Button
              kind="default"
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
            >
              Add all to {ADOPTED_GROUP}
            </Button>
          }
        >
          <div className="flex flex-col gap-1">
            {unfiled.map(entry => {
              const gone = dropping.includes(entry.tag)
              const on = footprint(entry.tag).text || `${entry.count}`
              return (
                <div key={entry.tag} className="flex items-center gap-3 flex-wrap text-sm">
                  <span className={`truncate ${gone ? 'text-ink-3 line-through' : 'text-ink-2'}`}>
                    {entry.tag}
                  </span>
                  {source.unfiledHref ? (
                    <Link
                      href={source.unfiledHref(entry.tag)}
                      className={`${LINK} shrink-0`}
                    >
                      {on}
                    </Link>
                  ) : (
                    <span className="text-ink-3 shrink-0">{on}</span>
                  )}
                  <Button
                    kind="quiet"
                    size="sm"
                    title={gone ? 'Keep it' : 'Take it off everything on Save'}
                    onClick={() => {
                      setDropping(current =>
                        gone ? current.filter(id => id !== entry.tag) : [...current, entry.tag],
                      )
                      setDone(false)
                    }}
                  >
                    {gone ? 'Undo' : 'Remove'}
                  </Button>
                  {draft.length > 0 && (
                    <select
                      value=""
                      onChange={event => {
                        const to = event.target.value
                        if (!to) return
                        patchGroup(to, group => ({
                          ...group,
                          tags: [...group.tags, { id: entry.tag, name: entry.tag }],
                        }))
                      }}
                      aria-label={`Add ${entry.tag} to a group`}
                      className={`${INPUT} ml-auto`}
                    >
                      <option value="">Add to…</option>
                      {draft.map(group => (
                        <option key={group.id} value={group.id}>
                          {group.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )
            })}
          </div>
        </Panel>
      )}

      {removed.length > 0 && (
        <Notice tone="bad">
          Saving removes{' '}
          {removed
            .map(tag => {
              const on = footprint(tag.id).text
              return on ? `${tag.name} (from ${on})` : tag.name
            })
            .join(', ')}
          {removed.some(tag => footprint(tag.id).count > 0) ? '. That cannot be undone.' : '.'}
        </Notice>
      )}

      {/* the list is longer than the window, and Save has to be in reach from any of it */}
      <div className="sticky bottom-0 z-10 py-3 bg-page border-t border-line flex items-center gap-3 flex-wrap">
        <Button busy={saving} onClick={save} disabled={!dirty || (removing && !checked)}>
          Save tags
        </Button>
        {done && <span className="text-sm text-win">Saved</span>}
        {dirty && !saving && (
          <Button
            kind="quiet"
            onClick={() => {
              setDraft(saved)
              setDropping([])
              setDone(false)
            }}
          >
            Discard changes
          </Button>
        )}
        {error && <span className="text-sm text-loss">{error}</span>}
      </div>
    </>
  )
}

/** One group: its name, its tags in the order they are offered, and a box to add one. */
function GroupCard<T>({
  userId,
  group,
  groups,
  source,
  footprint,
  onPatch,
  onPatchTag,
  onMoveTag,
  onRemove,
}: {
  userId: string
  group: TagGroup
  groups: TagGroup[]
  source: TagSource<T>
  footprint: (id: string) => { count: number; text: string }
  onPatch: (update: (group: TagGroup) => TagGroup) => void
  onPatchTag: (tagId: string, update: (tag: Tag) => Tag) => void
  onMoveTag: (tag: Tag, to: string | null) => void
  onRemove: () => void
}) {
  // the order is the order the chips are offered in everywhere
  const reorder = useReorder(
    group.tags.map(tag => tag.id),
    (id, to) => onPatch(current => ({ ...current, tags: moveIdTo(current.tags, id, to) })),
  )

  return (
    <Panel>
      <div className="flex items-center gap-2">
        <input
          value={group.name}
          onChange={event => onPatch(current => ({ ...current, name: event.target.value }))}
          aria-label="Group name"
          className={`${INPUT} flex-1 min-w-0 text-md! font-semibold`}
        />
        <ConfirmDelete
          onConfirm={onRemove}
          label={null}
          ask={`Remove ${group.name || 'this group'}?`}
          confirm="Remove group"
          title="Remove this group"
          warning={`Its ${group.tags.length === 1 ? 'tag goes' : `${group.tags.length} tags go`} with it, off everything carrying them. Nothing changes until you save.`}
        />
      </div>

      <div className="flex flex-col gap-1">
        {reorder
          .arrange(group.tags, tag => tag.id)
          .map(tag => (
            <div
              key={tag.id}
              {...reorder.item(tag.id)}
              className={reorder.dragging === tag.id ? `${LIFTED} px-1 -mx-1` : ''}
            >
              <TagRow
                userId={userId}
                tag={tag}
                group={group}
                groups={groups}
                source={source}
                footprint={footprint(tag.id)}
                handle={<DragHandle {...reorder.handle(tag.id)} />}
                onChange={update => onPatchTag(tag.id, update)}
                onMove={to => onMoveTag(tag, to)}
              />
            </div>
          ))}
      </div>

      <AddTag
        onAdd={name =>
          onPatch(current => ({ ...current, tags: [...current.tags, { id: newTagId(), name }] }))
        }
      />
    </Panel>
  )
}

/** One tag: its name, its colour or its links, the group it is in, and a way to be rid of it. */
function TagRow<T>({
  userId,
  tag,
  group,
  groups,
  source,
  footprint,
  handle,
  onChange,
  onMove,
}: {
  userId: string
  tag: Tag
  group: TagGroup
  groups: TagGroup[]
  source: TagSource<T>
  footprint: { count: number; text: string }
  handle: ReactNode
  onChange: (update: (tag: Tag) => Tag) => void
  onMove: (groupId: string | null) => void
}) {
  const [linking, setLinking] = useState(false)
  const [picking, setPicking] = useState(false)
  const links = (tag.studyIds?.length ?? 0) + (tag.patternIds?.length ?? 0)
  const color = tag.color ?? 'zinc'

  return (
    <div className="flex flex-col gap-2">
      {/* on a phone the name has the first line and what you do to it the second */}
      <div className="flex items-center gap-1.5 max-nav:flex-wrap max-nav:justify-end">
        {handle}
        {source.colors && (
          <button
            type="button"
            onClick={() => setPicking(current => !current)}
            title="Choose a colour"
            aria-expanded={picking}
            className="shrink-0 w-8 h-8 flex items-center justify-center rounded-control hover:bg-raised"
          >
            <span className={`w-3 h-3 rounded-full ${TAG_SWATCH[color]}`} />
          </button>
        )}
        <input
          value={tag.name}
          onChange={event => onChange(current => ({ ...current, name: event.target.value }))}
          aria-label={`Tag: ${tag.name}`}
          title={footprint.text ? `On ${footprint.text}` : 'Unused'}
          className={`${INPUT} flex-1 min-w-0 max-nav:min-w-[70%]`}
        />

        {source.links && (
          <Button
            kind="quiet"
            onClick={() => setLinking(current => !current)}
            aria-expanded={linking}
            title="The studies and patterns to go to for this tag"
          >
            {links > 0 ? `${links} ${links === 1 ? 'link' : 'links'}` : 'Links'}
          </Button>
        )}

        <span className="text-sm text-ink-3 w-14 text-right shrink-0 max-nav:hidden" title={footprint.text}>
          {footprint.count || 'Unused'}
        </span>

        {/* narrow, since what it shows is only an invitation to move the tag */}
        <select
          value=""
          onChange={event => onMove(event.target.value)}
          aria-label={`Move ${tag.name} to another group`}
          className={`${INPUT} w-20 max-nav:w-24 shrink-0`}
          title={`In ${group.name}. Pick another group to move it`}
        >
          <option value="" disabled>
            Move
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
          label={null}
          ask={`Remove ${tag.name || 'this tag'}?`}
          confirm="Remove tag"
          warning={`It comes off ${footprint.text || 'nothing: it is unused'}. Nothing changes until you save.`}
          title={`Remove this tag. It is on ${footprint.text || 'nothing'}`}
          className="shrink-0"
        />
      </div>

      {picking && (
        <div className="flex items-center gap-1.5 flex-wrap pl-6">
          {TAG_COLORS.map(option => (
            <button
              key={option}
              type="button"
              onClick={() => {
                onChange(current => {
                  const next = { ...current }
                  // grey is the default and is stored as nothing
                  if (option === 'zinc') delete next.color
                  else next.color = option
                  return next
                })
                setPicking(false)
              }}
              title={option}
              aria-label={`Colour ${option}`}
              className={`w-5 h-5 rounded-full ${TAG_SWATCH[option]} ${
                option === color
                  ? 'ring-2 ring-offset-2 ring-offset-surface ring-ink'
                  : 'opacity-80 hover:opacity-100'
              }`}
            />
          ))}
          <span className={`text-xs px-[7px] py-0.5 rounded-tag border ${TAG_PILL[color]}`}>
            {tag.name.trim() || 'tag'}
          </span>
        </div>
      )}

      {linking && (
        <div className="border-l-2 border-line-strong pl-3 py-1 mb-2">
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
      placeholder="Add a tag and press Enter"
      className={`${INPUT} w-full`}
    />
  )
}
