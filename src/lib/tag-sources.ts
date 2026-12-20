import {
  getGames,
  getGuides,
  getOpenings,
  getPatterns,
  getStudies,
  removeTagsEverywhere,
  removeTagsFrom,
  tagFootprint,
} from './firestore'
import { unfiledTags } from './review'
import { studyTagUsage, unfiledStudyTags } from './study-tags'
import { TAG_KINDS, flatTags, type TagGroup, type TagKind } from './tags'
import type { ExerciseGuide, GameRecord } from '@/types/chess'

/**
 * What the maintainer needs to know about the things one vocabulary is written on: how
 * to read them, how many carry a tag, which words they carry that the list does not
 * offer, and how to take a tag off all of them. The vocabulary itself is the same shape
 * for every kind, so this is the whole difference between the tabs of `/tags`.
 *
 * A new kind of tag is a row in `TAG_KINDS` and an entry here.
 */
export interface TagSource<T = unknown> {
  kind: TagKind
  /** What the tab says it is for. */
  intro: string
  /** Fresh before a removal, so "taken off everywhere" counts what is stored. */
  loadItems: (userId: string, fresh: boolean) => Promise<T>
  /** How many things carry the tag, and that said in words ('' for nothing). */
  footprint: (items: T, id: string) => { count: number; text: string }
  /** Words on the things that the vocabulary does not offer, commonest first. */
  unfiled: (items: T, groups: TagGroup[]) => { tag: string; count: number }[]
  removeEverywhere: (userId: string, items: T, ids: string[]) => Promise<void>
  /** Where the things carrying an unfiled word are listed. */
  unfiledHref?: (tag: string) => string
  /** Tags can point at studies and patterns to go to. */
  links?: boolean
  /** Tags carry a colour on the pills that draw them. */
  colors?: boolean
}

const some = (count: number, [one, many]: readonly [string, string]) =>
  `${count} ${count === 1 ? one : many}`

type Reviews = { games: GameRecord[]; guides: ExerciseGuide[] }

const mistakes: TagSource<Reviews> = {
  kind: 'mistakes',
  intro:
    'The words your mistakes and exercises are tagged with. Link a tag to a study or a pattern and it is one press away wherever the tag is used.',
  loadItems: async (userId, fresh) => {
    const [games, guides] = await Promise.all([
      getGames(userId, fresh ? { fresh: true } : undefined),
      getGuides(userId),
    ])
    return { games, guides }
  },
  footprint: ({ games, guides }, id) => {
    const { games: inGames, entries, exercises } = tagFootprint(games, guides, id)
    const text = [
      entries > 0 && `${some(entries, ['entry', 'entries'])} in ${some(inGames, ['game', 'games'])}`,
      exercises > 0 && some(exercises, ['exercise', 'exercises']),
    ]
      .filter(Boolean)
      .join(' and ')
    return { count: entries + exercises, text }
  },
  unfiled: ({ games }, groups) => unfiledTags(games, groups),
  removeEverywhere: (userId, { games, guides }, ids) =>
    removeTagsEverywhere(userId, games, guides, ids),
  unfiledHref: tag => `/dashboard?tag=${encodeURIComponent(tag)}`,
  links: true,
}

/** A kind whose things each hold a plain `tags` list. */
function tagged<T extends { id: string; tags?: string[] }>(
  kind: Exclude<TagKind, 'mistakes'>,
  intro: string,
  load: (userId: string, fresh: boolean) => Promise<T[]>,
  href?: (tag: string) => string,
): TagSource<T[]> {
  const usage = (items: T[]) => studyTagUsage(items.map(item => ({ tags: item.tags ?? [] })))
  return {
    kind,
    intro,
    loadItems: load,
    footprint: (items, id) => {
      const count = usage(items).get(id) ?? 0
      return { count, text: count > 0 ? some(count, TAG_KINDS[kind].noun) : '' }
    },
    unfiled: (items, groups) => {
      const counts = usage(items)
      return unfiledStudyTags(
        items.map(item => ({ tags: item.tags ?? [] })),
        flatTags(groups),
      ).map(tag => ({ tag, count: counts.get(tag) ?? 0 }))
    },
    removeEverywhere: async (userId, items, ids) => {
      await removeTagsFrom(userId, kind, items, ids)
    },
    unfiledHref: href,
    colors: true,
  }
}

// each source knows its own items; the maintainer only ever hands them back
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const TAG_SOURCES: Record<TagKind, TagSource<any>> = {
  mistakes,
  studies: tagged(
    'studies',
    'What a study can be about: the tags the study form offers and the finder narrows by.',
    userId => getStudies(userId),
    tag => `/studies?tag=${encodeURIComponent(tag)}`,
  ),
  patterns: tagged(
    'patterns',
    'What a pattern can be about: the tags the pattern form offers and the finder narrows by.',
    userId => getPatterns(userId, { fresh: true }),
    tag => `/patterns?tag=${encodeURIComponent(tag)}`,
  ),
  openings: tagged(
    'openings',
    'What groups your saved lines: lines reaching the same idea from different places share a tag, and the dashboard can narrow to every line carrying it.',
    (userId, fresh) => getOpenings(userId, fresh ? { fresh: true } : undefined),
  ),
}
