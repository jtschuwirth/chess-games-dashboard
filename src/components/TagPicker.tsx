'use client'

import Link from 'next/link'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import { LINK } from '@/components/ui'
import RemovableTag from '@/components/ui/RemovableTag'
import TagLinks from '@/components/TagLinks'
import { tagName, type TagGroup } from '@/lib/tags'

/**
 * Your vocabulary, picked for one entry.
 *
 * Lifted out of the review form when move notes needed the same control: two copies of
 * this list would be two vocabularies the first time one of them was edited.
 *
 * **There is no free-text box any more**, and its absence is the feature. Anything typed
 * into it became a tag, so the list grew a near-duplicate every time a word was reached
 * for rather than picked — `fork` beside `italian fork`, each counted separately, neither
 * total true about either. Adding a tag is now a deliberate act on the Tags page,
 * which is the difference between a vocabulary and a pile of words.
 *
 * What is stored is the tag's **id**; what is drawn is its current name. That is what
 * lets a tag be renamed once and read correctly on every review already carrying it.
 *
 * Open state is the caller's, held per entry rather than derived from "has no tags yet" —
 * derived, picking the first tag closed the picker under you, and tagging a move usually
 * takes more than one.
 */
export default function TagPicker({
  tags,
  open,
  onToggleOpen,
  onChange,
  patternTags,
  groups,
}: {
  /** Tag ids, as stored on the review. */
  tags: string[]
  open: boolean
  onToggleOpen: () => void
  onChange: (tags: string[]) => void
  /**
   * Your written-up patterns, offered as their own group above the vocabulary. A
   * pattern's name is its tag, so picking one here is what connects an entry to the
   * thing you wrote — and the name is its own id, which is why these need no lookup.
   */
  patternTags: string[]
  /** The account's vocabulary. */
  groups: TagGroup[]
}) {
  const toggle = (id: string) =>
    onChange(tags.includes(id) ? tags.filter(entry => entry !== id) : [...tags, id])

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-1.5 flex-wrap">
        {tags.length === 0 && <span className="text-sm text-ink-3">Nothing tagged yet.</span>}
        {tags.map(id => (
          <RemovableTag
            key={id}
            title={`Remove ${tagName(id, groups)}`}
            onRemove={() => onChange(tags.filter(entry => entry !== id))}
          >
            {tagName(id, groups)}
          </RemovableTag>
        ))}
      </div>

      <TagLinks tags={tags} groups={groups} />

      {/*
        A plain button rather than <details>: React nulls `currentTarget` on a toggle
        event, and reading it there crashed the page.
      */}
      <Button kind="quiet" size="sm" icon={open ? 'down' : 'right'} onClick={onToggleOpen} aria-expanded={open} className="self-start -ml-2.5">
        {open ? 'Hide tags' : 'Pick tags'}
      </Button>

      {open && (
        <div className="grid sm:grid-cols-2 gap-3">
          {/* patterns are linked by id now; a pattern name already on the entry stays removable */}
          {patternTags.some(tag => tags.includes(tag)) && (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <span className="text-sm text-ink-3">Patterns, as old tags</span>
              <div className="flex gap-1.5 flex-wrap">
                {patternTags.filter(tag => tags.includes(tag)).map(tag => (
                  <Chip key={tag} active={tags.includes(tag)} onClick={() => toggle(tag)}>
                    {tag}
                  </Chip>
                ))}
              </div>
            </div>
          )}

          {groups.filter(group => group.tags.length > 0).map(group => (
            <div key={group.id} className="flex flex-col gap-1.5">
              <span className="text-sm text-ink-3">{group.name}</span>
              <div className="flex gap-1.5 flex-wrap">
                {group.tags.map(tag => (
                  <Chip key={tag.id} active={tags.includes(tag.id)} onClick={() => toggle(tag.id)}>
                    {tag.name}
                  </Chip>
                ))}
              </div>
            </div>
          ))}

          {/*
            Tags on this entry that the vocabulary no longer offers. Shown rather than
            dropped, because the entry says what you thought at the time and this is the
            only place it can be taken off — and a tag that vanished from the form while
            staying on the review would read as the form being broken.
          */}
          {tags.some(id => !patternTags.includes(id) && !groups.some(g => g.tags.some(t => t.id === id))) && (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <span className="text-sm text-ink-3">
                Not in your vocabulary
              </span>
              <div className="flex gap-1.5 flex-wrap">
                {tags
                  .filter(
                    id => !patternTags.includes(id) && !groups.some(g => g.tags.some(t => t.id === id)),
                  )
                  .map(id => (
                    <Chip key={id} active onClick={() => toggle(id)}>
                      {id}
                    </Chip>
                  ))}
              </div>
              <span className="text-sm text-ink-3">
                Add it on the{' '}
                <Link href="/settings?tab=tags" target="_blank" className={LINK}>
                  Tags page
                </Link>{' '}
                to use it again, or click to take it off.
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
