'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { LINK_HREF, itemsOf, type LinkKind } from '@/components/MoveLinks'
import { useAuth } from '@/context/AuthContext'
import { linksOfTags, type TagGroup } from '@/lib/tags'

/**
 * What to study for the tags on a mistake or an exercise, one press away.
 *
 * Opened in a new tab: this sits in forms with unsaved words in them and in a drill half
 * way through, and neither survives leaving the page.
 */
export default function TagLinks({ tags, groups }: { tags: string[]; groups: TagGroup[] }) {
  const { user } = useAuth()
  const { studyIds, patternIds } = linksOfTags(tags, groups)
  const [names, setNames] = useState<Map<string, string>>(new Map())
  const userId = user?.uid
  const wantStudies = studyIds.length > 0
  const wantPatterns = patternIds.length > 0

  useEffect(() => {
    if (!userId) return
    let gone = false
    const read = (kind: LinkKind) =>
      itemsOf(userId, kind).then(
        items =>
          !gone &&
          setNames(current => new Map([...current, ...items.map(item => [item.id, item.label] as const)])),
        // a name that cannot be read costs the shortcut, not the form it sits in
        () => {},
      )
    if (wantStudies) read('studies')
    if (wantPatterns) read('patterns')
    return () => {
      gone = true
    }
  }, [userId, wantStudies, wantPatterns])

  const links = [
    ...studyIds.map(id => ({ id, kind: 'studies' as const, what: 'Study' })),
    ...patternIds.map(id => ({ id, kind: 'patterns' as const, what: 'Pattern' })),
    // a write-up deleted since it was linked has no name, and nowhere to go
  ].filter(link => names.has(link.id))
  if (links.length === 0) return null

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {links.map(link => (
        <Link
          key={link.id}
          href={`${LINK_HREF[link.kind]}${link.id}`}
          target="_blank"
          title="Opens in a new tab"
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-2.5 py-1 text-xs text-zinc-200 hover:border-zinc-500 hover:bg-zinc-800 transition-colors"
        >
          <span className="text-zinc-500">{link.what}</span>
          {names.get(link.id)} ↗
        </Link>
      ))}
    </div>
  )
}
