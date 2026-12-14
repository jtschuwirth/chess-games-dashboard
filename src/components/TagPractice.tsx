'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { getTagGroups } from '@/lib/firestore'
import { tagsLinkedTo, type TagGroup, type TagLinkField } from '@/lib/tags'

/**
 * From a study or a pattern to the drill, narrowed to the tags that point at it: your own
 * moves carrying the tag, or the exercises carrying it.
 */
export default function TagPractice({
  userId,
  field,
  id,
}: {
  userId: string
  field: TagLinkField
  id: string
}) {
  const [groups, setGroups] = useState<TagGroup[] | null>(null)

  useEffect(() => {
    let gone = false
    // fresh, because the tag may have been linked on another device; it is one document
    getTagGroups(userId, { fresh: true }).then(
      loaded => !gone && setGroups(loaded),
      () => {},
    )
    return () => {
      gone = true
    }
  }, [userId])

  if (!groups) return null
  const tags = tagsLinkedTo(field, id, groups)

  if (tags.length === 0) {
    return (
      <Link href="/tags" className="self-start text-xs text-zinc-600 hover:text-zinc-300 transition-colors">
        + Link a tag, to practise this from your mistakes
      </Link>
    )
  }

  const button =
    'px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors'
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-xs text-zinc-500">Practise</span>
      {tags.map(tag => (
        <div
          key={tag.id}
          className="inline-flex items-center rounded-lg border border-zinc-700 divide-x divide-zinc-700 overflow-hidden"
        >
          <span className="px-2.5 text-xs text-zinc-400">{tag.name}</span>
          <Link href={`/learn?${new URLSearchParams({ tags: tag.id })}`} className={button}>
            My mistakes
          </Link>
          <Link
            href={`/learn?${new URLSearchParams({ drill: 'exercises', about: tag.id })}`}
            className={button}
          >
            Exercises
          </Link>
        </div>
      ))}
    </div>
  )
}
