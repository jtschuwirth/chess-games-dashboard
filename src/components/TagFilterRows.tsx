'use client'

import { useMemo } from 'react'
import Chip from '@/components/Chip'
import FilterRow from '@/components/FilterRow'
import { NO_TAG, carriesEveryTag } from '@/lib/mistakes'
import { groupTags, type TagGroup } from '@/lib/tags'

/**
 * Your own tags as filter rows, one per group, for anything that carries them: a move of
 * yours or a coach's exercise. A chip is one tag name, standing for every id it names.
 */
export default function TagFilterRows({
  tagged,
  picked,
  onChange,
  noun,
  groups,
  every = false,
}: {
  /** The tags on each thing being narrowed, with the other rows in force and not this one. */
  tagged: string[][]
  picked: string[]
  onChange: (tags: string[]) => void
  noun: string
  /** The vocabulary the tags are from. The mistakes' own when absent. */
  groups?: TagGroup[]
  /** Whether all of the tags picked are asked for, rather than any. */
  every?: boolean
}) {
  const counts = useMemo(() => {
    // each counts once under every tag it carries, and once under "no tag" if it has none
    const by = new Map<string, number>()
    for (const tags of tagged) {
      // what a press would leave: this tag beside the ones already picked
      if (every && !carriesEveryTag(tags, picked)) continue
      for (const tag of tags.length > 0 ? tags : [NO_TAG]) by.set(tag, (by.get(tag) ?? 0) + 1)
    }
    return by
  }, [tagged, picked, every])
  // off everything there is, so that a tag with nothing left is disabled and keeps its place
  const ids = new Set([...tagged.flat(), ...picked])
  ids.delete(NO_TAG)

  const chip = (name: string, names: string[]) => {
    const on = names.some(id => picked.includes(id))
    const count = names.reduce((sum, id) => sum + (counts.get(id) ?? 0), 0)
    return (
      <Chip
        key={names[0]}
        active={on}
        disabled={count === 0 && !on}
        title={`${count} ${noun}${count === 1 ? '' : 's'}`}
        onClick={() => onChange(on ? picked.filter(tag => !names.includes(tag)) : [...picked, ...names])}
      >
        {name}
      </Chip>
    )
  }

  return (
    <>
      {groupTags(ids, groups).map(group => (
        <FilterRow
          key={group.tags[0].ids[0]}
          label={group.name}
          title={`The tags on the ${noun}: ${every ? 'all' : 'any'} of the ones picked, in any group`}
        >
          {group.tags.map(tag => chip(tag.name, tag.ids))}
        </FilterRow>
      ))}
      <FilterRow label="Untagged">{chip('No tag', [NO_TAG])}</FilterRow>
    </>
  )
}
