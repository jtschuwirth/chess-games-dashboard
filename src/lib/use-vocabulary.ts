'use client'

import { useEffect, useState } from 'react'
import { getVocabulary } from './firestore'
import { flatTags, type Tag, type TagKind } from './tags'

/**
 * One tag vocabulary in order, for a screen that only names or picks its tags: the
 * device's copy at once, the server's behind it. Empty until it arrives, which draws
 * each tag by its id — readable for a word adopted off a document. A new `version` reads it again.
 */
export function useVocabulary(userId: string, kind: TagKind, version = 0): Tag[] {
  const [tags, setTags] = useState<Tag[]>([])
  useEffect(() => {
    let live = true
    getVocabulary(userId, kind, { onFresh: fresh => live && setTags(flatTags(fresh)) })
      .then(groups => live && setTags(flatTags(groups)))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [userId, kind, version])
  return tags
}
