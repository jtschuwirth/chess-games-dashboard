import { moveTo } from './reorder'
import { TAG_COLORS, TAG_SWATCH, type Tag, type TagColor } from './tags'

/**
 * The tag vocabulary a study is filed under, which belongs to the account rather than to
 * the code.
 *
 * Tags replaced `kind` and `color` because a study is an opening *and* a structure often
 * enough that picking one was picking wrong. What they were given instead was free text,
 * canonicalised on the way in, with the vocabulary read off the studies themselves — so
 * writing a word on a study was the whole of adding it.
 *
 * That is the review form's own lesson wearing the other hat. A tag is what the finder
 * narrows by, and a list of words you extend by typing is a list that drifts: `isolani`
 * and `isolated pawn` typed a month apart are two rows describing one thing, and
 * lower-casing the string answers the spelling and not the choice. A vocabulary is fixed
 * at the moment you use it, and you are the one who fixes it: the maintainer at
 * `/tags` is where it is edited, and what you save is stored on your own user
 * document.
 *
 * There is **no seed**. The review vocabulary ships with one because the ways a move goes
 * wrong are much the same for everybody; what your studies are about is not, so the list
 * starts at whatever is already on them and grows by a deliberate act.
 *
 * Patterns use the same machinery with a list of their own (`patternTags`, kept on the same page): the words a pattern is filed under are not the words a study is.
 * The names below still say "study" because that is where they started.
 */

/**
 * Anything filed under the vocabulary: a study, or since they lost their `kind`, a
 * pattern. The maintainer, the counts and the finder's rows only ever read the ids, so
 * one set of rules serves both — each with its own list on the user document.
 */
export interface Tagged {
  tags: string[]
}

/** A study's or a pattern's tag: the one `Tag` every vocabulary is made of. */
export type StudyTag = Tag
export type StudyTagColor = TagColor
export const STUDY_TAG_COLORS = TAG_COLORS
export const STUDY_TAG_SWATCH = TAG_SWATCH

/**
 * Tags in the shape they are stored and compared in: trimmed, deduplicated, lower-cased
 * and in order.
 *
 * What is stored is the **id** of a tag in `lib/study-tags.ts`, which for a word adopted
 * off a study is the word itself — so the canonical form is what the vocabulary matches
 * against and what a `?tag=` link carries. Lower-cased and de-spaced for that reason: the
 * ids minted by the maintainer are already in this shape, and a word typed before the
 * vocabulary existed has to arrive as the same string every time or `Opening` and
 * `opening` would be two tags describing one thing.
 */
export function readTags(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : []
  const seen = new Set<string>()
  const out: string[] = []
  for (const tag of list) {
    if (typeof tag !== 'string') continue
    const clean = tag.trim().toLowerCase().replace(/\s+/g, ' ')
    if (clean.length === 0 || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
  }
  return out.sort()
}

/** Every tag id the vocabulary offers. */
export function studyTagIds(tags: StudyTag[]): Set<string> {
  return new Set(tags.map(tag => tag.id))
}

/**
 * What to call a stored tag on screen.
 *
 * Falls back to the id, which is never a placeholder: a tag adopted off a study is the
 * word it started as, so an id with no entry still reads as the thing it meant. That is
 * what makes it safe to draw a tag the vocabulary has never heard of rather than hiding
 * one a study is carrying.
 */
export function studyTagName(id: string, tags: StudyTag[]): string {
  return tags.find(tag => tag.id === id)?.name ?? id
}

/**
 * A study's tags in the vocabulary's order, which is the order to draw them in.
 *
 * A study stores its tags in the order they were picked, which says nothing: the order
 * that means something is the one you arranged in the maintainer, so rearranging the list
 * there rearranges every study at once. Nothing is rewritten — the order is read at the
 * point of display, like the name. A word the list has never heard of goes last, in the
 * order the study has it.
 */
export function orderedStudyTags(ids: string[], tags: StudyTag[]): string[] {
  const rank = new Map(tags.map((tag, index) => [tag.id, index]))
  return ids
    .map((id, index) => ({ id, index }))
    .sort(
      (a, b) =>
        (rank.get(a.id) ?? tags.length + a.index) - (rank.get(b.id) ?? tags.length + b.index),
    )
    .map(entry => entry.id)
}

/**
 * A vocabulary in the order its list was dragged into, which cuts across the groups. A tag
 * added since goes last, in the vocabulary's own order.
 */
export function inTagOrder(tags: StudyTag[], order: unknown): StudyTag[] {
  if (!Array.isArray(order)) return tags
  const rank = new Map(order.map((id, index) => [id, index]))
  // the sort is stable, so the unplaced keep the order they came in
  return [...tags].sort((a, b) => (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length))
}

/** The vocabulary after one of the tags `shown` is dropped at `to` among them. */
export function moveShownTag(tags: StudyTag[], shown: string[], id: string, to: number): StudyTag[] {
  return inTagOrder(tags, moveTo(shown, shown.indexOf(id), to))
}

/**
 * A list in sections, each thing once, under the first of its tags in the vocabulary's
 * order. So arranging the maintainer with the narrow words first is what decides whether
 * a rook ending is listed under rook endings or under endgames. Untagged comes last, as ''.
 */
export function sectionsByTag<T>(
  items: T[],
  tagsOf: (item: T) => string[],
  tags: StudyTag[],
): { tag: string; items: T[] }[] {
  const by = new Map<string, T[]>()
  for (const item of items) {
    const tag = orderedStudyTags(tagsOf(item), tags)[0] ?? ''
    by.set(tag, [...(by.get(tag) ?? []), item])
  }
  const order = orderedStudyTags([...by.keys()].filter(Boolean).sort(), tags)
  return [...order, ''].flatMap(tag => (by.has(tag) ? [{ tag, items: by.get(tag)! }] : []))
}

/** How many studies carry each tag — what the maintainer counts before it removes one. */
export function studyTagUsage(studies: Tagged[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const study of studies) {
    for (const id of new Set(study.tags)) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return counts
}

/**
 * Tags a study carries that the vocabulary does not offer, commonest first.
 *
 * Every tag written before the maintainer existed lands here, which is what makes the
 * list editable without a migration: adopting one keeps the word as its id, so every
 * study already carrying it points at the new entry from the moment it is saved. The
 * review maintainer's `UNFILED` row, one collection along.
 */
export function unfiledStudyTags(studies: Tagged[], tags: StudyTag[]): string[] {
  const known = studyTagIds(tags)
  const counts = studyTagUsage(studies)
  return [...counts.keys()]
    .filter(id => !known.has(id))
    .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || a.localeCompare(b))
}

/**
 * The tags the finder offers: the vocabulary in the order you arranged it, then whatever
 * is on a study and not in it.
 *
 * In use only. The finder narrows a list of studies, so a word no study carries offers
 * nothing but a dead chip — the vocabulary is where unused words live, and the study form
 * is where they are picked. A word on a study that the list has never heard of is still
 * drawn, because those studies are real and a filter that cannot name them is a filter
 * that lies about the list; it is how this stays honest while the vocabulary is half
 * written.
 */
export function offeredStudyTags(studies: Tagged[], tags: StudyTag[]): string[] {
  const inUse = studyTagUsage(studies)
  return [
    ...tags.map(tag => tag.id).filter(id => inUse.has(id)),
    ...unfiledStudyTags(studies, tags),
  ]
}
