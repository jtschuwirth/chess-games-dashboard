'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { LINK } from '@/components/ui'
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
      <p className="text-sm text-ink-3">
        <Link href="/settings?tab=tags" className={LINK}>
          Link a tag
        </Link>{' '}
        to practise this from your mistakes.
      </p>
    )
  }

  return (
    <ul className="flex flex-col gap-1.5 text-sm text-ink-2">
      {tags.map(tag => (
        <li key={tag.id} className="flex items-center gap-x-3 gap-y-1 flex-wrap">
          <span>Practise {tag.name} from</span>
          <Link href={`/learn?${new URLSearchParams({ tags: tag.id })}`} className={LINK}>
            my mistakes
          </Link>
          <Link href={`/learn?${new URLSearchParams({ drill: 'exercises', about: tag.id })}`} className={LINK}>
            exercises
          </Link>
        </li>
      ))}
    </ul>
  )
}
