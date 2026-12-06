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
 * `/studies/tags` is where it is edited, and what you save is stored on your own user
 * document.
 *
 * There is **no seed**. The review vocabulary ships with one because the ways a move goes
 * wrong are much the same for everybody; what your studies are about is not, so the list
 * starts at whatever is already on them and grows by a deliberate act.
 *
 * Patterns use the same machinery with a list of their own (`patternTags`, kept at
 * `/patterns/tags`): the words a pattern is filed under are not the words a study is.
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

/**
 * One tag: a name you can change and an id you cannot.
 *
 * Studies store the **id**, so renaming a tag renames it on every study already carrying
 * it with nothing rewritten — the name is looked up at the point of display and nowhere
 * else. The same split the review vocabulary makes, and for the same reason: a word in a
 * list is exactly the kind of thing you fix the spelling of.
 */
export interface StudyTag {
  /** Stable for the life of the tag. What a study stores and what a `?tag=` link carries. */
  id: string
  /** What it is called now. Changing it reaches every study at once. */
  name: string
  /** The pill's colour. Absent is the plain grey every tag had before colours existed. */
  color?: StudyTagColor
}

/**
 * The colours a tag can be, in the order the maintainer offers them.
 *
 * A short fixed list rather than a picker, because the point is that tags read apart at a
 * glance, and twelve hues that are each clearly themselves do that where a free colour
 * wheel hands you two blues nobody can tell apart. The classes are spelled out whole —
 * Tailwind finds classes by reading the source, so a class assembled from a variable is a
 * class it never generates.
 *
 * These are yours to mean anything by. Elsewhere in the app a hue carries one fixed
 * meaning — red a blunder, violet the engine — and a tag is the one place that does not
 * apply: it is your own word, sitting on a list of studies, beside nothing it could be
 * confused with.
 */
export const STUDY_TAG_COLORS = [
  'zinc',
  'red',
  'orange',
  'amber',
  'lime',
  'emerald',
  'teal',
  'sky',
  'indigo',
  'violet',
  'fuchsia',
  'rose',
] as const

export type StudyTagColor = (typeof STUDY_TAG_COLORS)[number]

/** The pill: border, fill and ink, readable on the dark panels. */
export const STUDY_TAG_PILL: Record<StudyTagColor, string> = {
  zinc: 'border-zinc-600 bg-zinc-800 text-zinc-200',
  red: 'border-red-500/60 bg-red-500/15 text-red-200',
  orange: 'border-orange-500/60 bg-orange-500/15 text-orange-200',
  amber: 'border-amber-500/60 bg-amber-500/15 text-amber-200',
  lime: 'border-lime-500/60 bg-lime-500/15 text-lime-200',
  emerald: 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200',
  teal: 'border-teal-500/60 bg-teal-500/15 text-teal-200',
  sky: 'border-sky-500/60 bg-sky-500/15 text-sky-200',
  indigo: 'border-indigo-400/60 bg-indigo-500/15 text-indigo-200',
  violet: 'border-violet-500/60 bg-violet-500/15 text-violet-200',
  fuchsia: 'border-fuchsia-500/60 bg-fuchsia-500/15 text-fuchsia-200',
  rose: 'border-rose-500/60 bg-rose-500/15 text-rose-200',
}

/** The solid swatch the maintainer draws for each colour. */
export const STUDY_TAG_SWATCH: Record<StudyTagColor, string> = {
  zinc: 'bg-zinc-400',
  red: 'bg-red-500',
  orange: 'bg-orange-500',
  amber: 'bg-amber-400',
  lime: 'bg-lime-400',
  emerald: 'bg-emerald-500',
  teal: 'bg-teal-400',
  sky: 'bg-sky-400',
  indigo: 'bg-indigo-400',
  violet: 'bg-violet-500',
  fuchsia: 'bg-fuchsia-500',
  rose: 'bg-rose-500',
}

function readColor(raw: unknown): StudyTagColor | undefined {
  return typeof raw === 'string' && (STUDY_TAG_COLORS as readonly string[]).includes(raw)
    ? (raw as StudyTagColor)
    : undefined
}

/** The pill classes for a stored tag, grey for one the vocabulary has never heard of. */
export function studyTagPill(id: string, tags: StudyTag[]): string {
  return STUDY_TAG_PILL[tags.find(tag => tag.id === id)?.color ?? 'zinc']
}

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

/** Enough for any vocabulary worth reading, and a ceiling on the document's size. */
export const MAX_STUDY_TAGS = 120

/** What a tag on a study that the vocabulary does not offer is filed under. */
export const UNFILED_STUDY_TAG = 'Not in your vocabulary'

/**
 * An id for a tag you have just added.
 *
 * Random rather than spelled out of the name, which is the whole point of the split: an
 * id derived from the name would change with it and orphan every study carrying the old
 * one. Lower-case by construction, because a stored tag is canonicalised by `readTags`
 * and an id it would rewrite is an id no study could match. Called from an event handler
 * and never from a render, which is what the purity rule asks.
 */
export function newStudyTagId(): string {
  return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

/**
 * A stored vocabulary in the shape the rest of the code expects.
 *
 * Two shapes are read: the one written here, and a plain string — which is what a
 * hand-edited document is most likely to hold and what a word adopted off a study means,
 * since a tag was its own identity before this existed. A bare string becomes
 * `{ id: s, name: s }`, so the two shapes describe the same vocabulary. Normalise on
 * read, never migrate.
 *
 * Ids are de-duplicated and trimmed; **names are left exactly as typed**, because the
 * editor writes through this on every keystroke and a half-typed name must not be
 * rearranged under the cursor — the phase editor's lesson. The order is yours: it is the
 * order the chips are offered in, so sorting here would take that away.
 */
export function normalizeStudyTags(raw: unknown): StudyTag[] {
  if (!Array.isArray(raw)) return []

  const seen = new Set<string>()
  const out: StudyTag[] = []

  for (const entry of raw) {
    const tag =
      typeof entry === 'string'
        ? { id: entry.trim(), name: entry.trim() }
        : entry && typeof entry === 'object'
          ? {
              id: String((entry as StudyTag).id ?? '').trim(),
              name: String((entry as StudyTag).name ?? '').trim(),
              color: readColor((entry as StudyTag).color),
            }
          : null

    if (!tag || tag.id.length === 0) continue
    if (seen.has(tag.id) || seen.size >= MAX_STUDY_TAGS) continue

    seen.add(tag.id)
    // a tag whose name was cleared still has to be pickable, and its id is what it was
    const name = tag.name.length > 0 ? tag.name : tag.id
    // grey is the default and is stored as nothing, and `undefined` would reject the document
    out.push(tag.color && tag.color !== 'zinc' ? { id: tag.id, name, color: tag.color } : { id: tag.id, name })
  }

  return out
}

/** The vocabulary in the shape Firestore will take: trimmed, with nothing half-written. */
export function studyTagsBody(tags: StudyTag[]): StudyTag[] {
  return normalizeStudyTags(tags.map(tag => ({ ...tag, name: tag.name.trim() })))
}

/** Whether the working copy says anything the stored one does not. */
export function studyTagsChanged(working: StudyTag[], stored: StudyTag[]): boolean {
  return JSON.stringify(studyTagsBody(working)) !== JSON.stringify(studyTagsBody(stored))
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

/** The vocabulary with a word adopted off a study: the word is the id, so nothing moves. */
export function adoptStudyTag(tags: StudyTag[], word: string): StudyTag[] {
  const clean = word.trim().toLowerCase().replace(/\s+/g, ' ')
  if (clean.length === 0 || tags.some(tag => tag.id === clean)) return tags
  return [...tags, { id: clean, name: clean }]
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
