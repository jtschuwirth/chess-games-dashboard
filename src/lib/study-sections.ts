/**
 * The sections a study is composed of: what kinds there are, and the section you set up.
 *
 * The fixed study page had ten panels in one order on every study, which is the right
 * answer exactly once — for the study it was designed against. An endgame study carried
 * an empty Openings panel; a repertoire study had nowhere to put what it actually wanted
 * to say; and improving any of it meant changing the page for all of them.
 *
 * So a study is a list of **sections**, and a section is a document of its own: its name,
 * its prompt and the knobs its kind offers, shared by every study using it. Those are
 * read at the point of display and stored nowhere else, so renaming a section renames it
 * on every study already carrying it with nothing rewritten — the tag vocabulary's
 * bargain, for the same reason.
 *
 * What a section is *made of* is the one part that stays in code. `SECTION_KINDS` is a
 * short list because each entry is a different editor and a different thing to read, and
 * a kind you cannot file under one of them is usually two sections. Everything above
 * them — how many sections there are, what they are called, what they ask for, what order
 * they come in — is data.
 */
import { emptyLine, lineBody, lineHasContent, normalizeLine } from './pattern'
import type {
  Color,
  IdeaRank,
  ModelGameRef,
  NewStudySectionTemplate,
  PatternLine,
  StudyIdea,
  StudyRef,
  StudySection,
  StudySectionKind,
  StudySectionTemplate,
} from '@/types/chess'

/** Which option a kind offers. The form draws these and nothing else. */
export type SectionOption = 'sides' | 'ranks' | 'embed' | 'placeholder'

export interface SectionKindSpec {
  kind: StudySectionKind
  /** What the kind is called where a kind is picked. */
  label: string
  /** What it is for, as the tooltip on its chip — the one sentence a kind needs. */
  about: string
  /**
   * Which content field a section of this kind uses. `none` is a section that reads
   * rather than stores: the results section is the dashboard's own slice for whatever
   * openings this study points at, so there is nothing of its own to keep.
   */
  content:
    | 'ideas'
    | 'boards'
    | 'studies'
    | 'games'
    | 'patternIds'
    | 'openingIds'
    | 'guideIds'
    | 'links'
    | 'note'
    | 'none'
  options: SectionOption[]
  /** What a new section of this kind is called and asks for until you say otherwise. */
  title: string
  prompt: string
}

/** The studies section, in words that fit an ending or a structure as well as an opening. */
const RELATED = {
  title: 'Related studies',
  hint: 'Other studies worth opening from here — say how they connect.',
}
/** What it was called while it only thought of openings, as it is stored in older accounts. */
const RELATED_WAS = {
  title: 'Leads into',
  hint: 'Another study this one runs into — say which line gets there.',
}

/**
 * Every kind of section, in the order they are offered.
 *
 * The order reads as three groups, the one the fixed page settled on and the only part of
 * it worth keeping: what you write (prose, a paragraph, boards), what you point at
 * (openings, your results there, patterns, other studies, exercise sheets, model games), and where it is
 * written up elsewhere (links).
 */
export const SECTION_KINDS: SectionKindSpec[] = [
  {
    kind: 'prose',
    label: 'Text',
    about: 'Free text with headings and lists, or lines split by side and rank',
    content: 'ideas',
    options: ['sides', 'ranks', 'placeholder'],
    title: 'Overview',
    prompt: 'What this is, and what it is trying to get.',
  },
  {
    kind: 'text',
    label: 'Paragraph',
    about: 'One block of prose, for a section whose answer is a sentence rather than a list',
    content: 'note',
    options: ['placeholder'],
    title: 'Notes',
    prompt: 'Anything that does not fit a list.',
  },
  {
    kind: 'boards',
    label: 'Boards',
    about: 'One idea, explained once and shown on as many boards as it needs',
    content: 'boards',
    options: [],
    title: 'Boards',
    prompt: 'A line or a position to read the rest of this against.',
  },
  {
    kind: 'openings',
    label: 'Openings',
    about: 'Saved opening lines — and what lets a results section read your own games',
    content: 'openingIds',
    options: [],
    title: 'Openings',
    prompt: 'The saved lines this covers.',
  },
  {
    kind: 'results',
    label: 'Your games',
    about: 'How your own games in this study’s openings have gone. Reads; stores nothing',
    content: 'none',
    options: [],
    title: 'Your games here',
    prompt: 'Link a saved line and how those games went is read off it.',
  },
  {
    kind: 'patterns',
    label: 'Patterns',
    about: 'Ideas written up on the patterns page, each with its drill behind it',
    content: 'patternIds',
    options: [],
    title: 'Patterns here',
    prompt: 'Ideas written up on the patterns page. Link one and it can be drilled there.',
  },
  {
    kind: 'studies',
    label: 'Studies',
    about: 'Other studies, each with a note saying how the two connect',
    content: 'studies',
    options: [],
    title: RELATED.title,
    prompt: RELATED.hint,
  },
  {
    kind: 'exercises',
    label: 'Exercises',
    about: 'Exercise sheets to practise this on, each saying how far through it you are',
    content: 'guideIds',
    options: [],
    title: 'Exercises',
    prompt: 'Sheets that train this. Link one and it is a press away.',
  },
  {
    kind: 'models',
    label: 'Model games',
    about: 'Games somebody else played, each opened on the move it is cited for',
    content: 'games',
    options: [],
    title: 'Model games',
    prompt: 'Games showing it played, each opened on the move it is here for.',
  },
  {
    kind: 'links',
    label: 'Links',
    about: 'Where else this is written up — a video, an article, a lichess chapter',
    content: 'links',
    options: ['embed'],
    title: 'References',
    prompt: 'Where else this is written up — a video, a book, an article.',
  },
]

export const SECTION_KIND_BY_ID = new Map(SECTION_KINDS.map(spec => [spec.kind, spec]))

export function sectionKind(kind: StudySectionKind): SectionKindSpec {
  const found = SECTION_KIND_BY_ID.get(kind)
  if (!found) throw new Error(`No section kind called ${kind}`)
  return found
}

export const SECTION_KIND_LABEL: Record<StudySectionKind, string> = Object.fromEntries(
  SECTION_KINDS.map(spec => [spec.kind, spec.label]),
) as Record<StudySectionKind, string>

/**
 * A kind's colour, drawn from families the analysis has not already spent: red is a
 * blunder, amber a mistake, violet the engine, sky a review, emerald a move that held.
 */
export const SECTION_KIND_BADGE: Record<StudySectionKind, string> = {
  prose: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
  text: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
  boards: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  openings: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
  results: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  patterns: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30',
  studies: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  exercises: 'bg-lime-500/15 text-lime-300 border-lime-500/30',
  models: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  links: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
}

/**
 * A kind off a stored document or a query string, or null.
 *
 * Checked against the list rather than cast, the rule every stored shape here follows: a
 * hand-edited document must not be able to invent a kind the screen cannot draw.
 */
export function readSectionKind(raw: unknown): StudySectionKind | null {
  return typeof raw === 'string' && SECTION_KIND_BY_ID.has(raw as StudySectionKind)
    ? (raw as StudySectionKind)
    : null
}

/* ------------------------------------------------------------------ templates */

/** A new section of a kind, with that kind's own defaults in it. */
export function newSectionTemplate(
  kind: StudySectionKind,
  createdAt: number = Date.now(),
): NewStudySectionTemplate {
  const spec = sectionKind(kind)
  return { kind, title: spec.title, hint: spec.prompt, createdAt }
}

/**
 * A section in the shape Firestore will take.
 *
 * Every optional field is set or left out and never assigned `undefined` — an undefined
 * value rejects the whole document rather than the field, which is a save that fails for
 * a reason nothing on screen can explain. An option its kind does not offer is dropped
 * rather than kept, so a section re-filed from prose to boards cannot carry a `sides` to
 * be read back the moment it is prose again — the same reason `updatePattern` clears
 * every optional field the body did not set.
 *
 * `updatedAt` is left out deliberately: the writer stamps it, so a save can neither
 * forget it nor round-trip a stale one.
 */
export function sectionTemplateBody(
  template: NewStudySectionTemplate,
): NewStudySectionTemplate {
  const spec = sectionKind(template.kind)
  const body: NewStudySectionTemplate = {
    kind: template.kind,
    title: template.title.trim(),
    hint: template.hint.trim(),
    createdAt: template.createdAt,
  }

  if (spec.options.includes('sides') && template.sides) body.sides = true
  if (spec.options.includes('ranks') && template.ranks) body.ranks = true
  if (spec.options.includes('embed') && template.embed) body.embed = true
  if (
    spec.options.includes('placeholder') &&
    template.placeholder &&
    template.placeholder.trim().length > 0
  ) {
    body.placeholder = template.placeholder.trim()
  }

  return body
}

/**
 * A stored section in the shape the code expects.
 *
 * A document whose kind the screen cannot draw is **dropped**, which is the opposite of
 * what a study does with an unknown kind and deliberately: a study is prose somebody
 * wrote and mis-filing it is better than losing it, where a section with no editor behind
 * it is a panel that cannot be rendered at all.
 */
export function normalizeSectionTemplate(raw: unknown): StudySectionTemplate | null {
  if (!raw || typeof raw !== 'object') return null
  const stored = raw as Partial<StudySectionTemplate> & { id?: string }
  const kind = readSectionKind(stored.kind)
  if (!kind || typeof stored.id !== 'string' || stored.id.length === 0) return null

  const spec = sectionKind(kind)
  // the app's own old wording is read as the new one; a word you changed is yours and stays
  const current = (field: 'title' | 'hint', text: string) =>
    kind === 'studies' && text === RELATED_WAS[field] ? RELATED[field] : text

  return {
    id: stored.id,
    kind,
    title:
      typeof stored.title === 'string' && stored.title.length > 0
        ? current('title', stored.title)
        : spec.title,
    hint: typeof stored.hint === 'string' ? current('hint', stored.hint) : '',
    ...(spec.options.includes('sides') && stored.sides === true ? { sides: true } : {}),
    ...(spec.options.includes('ranks') && stored.ranks === true ? { ranks: true } : {}),
    ...(spec.options.includes('embed') && stored.embed === true ? { embed: true } : {}),
    ...(spec.options.includes('placeholder') && typeof stored.placeholder === 'string'
      ? { placeholder: stored.placeholder }
      : {}),
    createdAt: typeof stored.createdAt === 'number' ? stored.createdAt : 0,
    ...(typeof stored.updatedAt === 'number' ? { updatedAt: stored.updatedAt } : {}),
  }
}

export function sectionTemplateChanged(
  a: NewStudySectionTemplate,
  b: NewStudySectionTemplate,
): boolean {
  return JSON.stringify(sectionTemplateBody(a)) !== JSON.stringify(sectionTemplateBody(b))
}

/**
 * The set the fixed study page had, as real sections you can rename, reword and throw
 * away.
 *
 * Offered rather than written on first load, because seeding a user's own collection
 * without being asked is a write nobody pressed — and these are a starting point rather
 * than the answer, which is the whole reason they are documents now.
 */
export const STARTER_SECTIONS: {
  kind: StudySectionKind
  title: string
  hint: string
  sides?: boolean
  ranks?: boolean
  embed?: boolean
  placeholder?: string
}[] = [
  {
    kind: 'prose',
    title: 'Overview',
    hint: 'What this is, and what it is trying to get.',
    placeholder: 'White gives up the centre pawn for pieces and an initiative',
  },
  {
    kind: 'boards',
    title: 'Boards',
    hint: 'A line or a position to read the rest of this against — a PGN or a FEN.',
  },
  {
    kind: 'prose',
    title: 'Plans and ideas',
    hint: 'What each side is trying to do, and what to punish when they get it wrong.',
    sides: true,
    ranks: true,
    placeholder: 'Push the isolani to d5 at the right moment, or sit on it with Nd4',
  },
  {
    kind: 'patterns',
    title: 'Patterns here',
    hint: 'Ideas written up on the patterns page. Link one and it can be drilled there.',
  },
  {
    kind: 'studies',
    title: RELATED.title,
    hint: RELATED.hint,
  },
  {
    kind: 'exercises',
    title: 'Exercises',
    hint: 'Sheets that train this. Link one and it is a press away.',
  },
  {
    kind: 'models',
    title: 'Model games',
    hint: 'Games showing it played, each opened on the move it is here for.',
  },
  {
    kind: 'openings',
    title: 'Openings',
    hint: 'The saved lines this covers. Link one and your own games here are read off it.',
  },
  {
    kind: 'results',
    title: 'Your games here',
    hint: 'How the games that reached these lines have gone.',
  },
  {
    kind: 'links',
    title: 'Line studies',
    hint: 'A lichess study of these lines. Paste a chapter and it plays here on a board.',
    embed: true,
  },
  {
    kind: 'links',
    title: 'References',
    hint: 'Where else this is written up — a video, a book, an article.',
  },
]

/* ------------------------------------------------------------------- sections */

/**
 * An id for a section on a study, or for a line inside one.
 *
 * Random rather than an index: an index changes under a reorder, and a draft pointing at
 * "the third section" is pointing at whichever section is third. Called from an event
 * handler and never from a render, which is what the purity rule asks.
 */
export function newSectionId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

/** A section of this template with nothing in it — the one content field its kind uses. */
export function emptySection(template: StudySectionTemplate): StudySection {
  const section: StudySection = { id: newSectionId(), templateId: template.id }

  switch (sectionKind(template.kind).content) {
    case 'ideas':
      section.ideas = []
      break
    case 'boards':
      section.boards = [emptyLine()]
      break
    case 'studies':
      section.studies = []
      break
    case 'games':
      section.games = []
      break
    case 'patternIds':
      section.patternIds = []
      break
    case 'openingIds':
      section.openingIds = []
      break
    case 'guideIds':
      section.guideIds = []
      break
    case 'links':
      section.links = []
      break
    case 'note':
      section.note = ''
      break
    case 'none':
      break
  }

  return section
}

function readIds(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []
}

/**
 * A stored section in the shape the code expects.
 *
 * A section whose template is gone is kept rather than dropped — the study page draws it
 * as a section whose definition is missing and offers to take it off, because what is in
 * it is prose somebody wrote and a deleted template must not take it with it. Which is
 * also why the templates screen refuses to delete one a study is still using.
 */
export function normalizeStudySection(raw: unknown, index: number): StudySection | null {
  if (!raw || typeof raw !== 'object') return null
  const stored = raw as Partial<StudySection>
  if (typeof stored.templateId !== 'string' || stored.templateId.length === 0) return null

  const section: StudySection = {
    id: typeof stored.id === 'string' && stored.id.length > 0 ? stored.id : `section-${index}`,
    templateId: stored.templateId,
    ...(typeof stored.title === 'string' && stored.title.length > 0 ? { title: stored.title } : {}),
  }

  if (Array.isArray(stored.ideas)) {
    section.ideas = stored.ideas
      .filter((idea): idea is StudyIdea => Boolean(idea) && typeof idea === 'object')
      .map((idea, at) => ({
        ...idea,
        id: idea.id || `idea-${at}`,
        section: 'overview',
        text: typeof idea.text === 'string' ? idea.text : '',
      }))
  }

  if (Array.isArray(stored.boards)) {
    section.boards = stored.boards
      .map(normalizeLine)
      .filter((line): line is PatternLine => line !== null)
  }

  if (Array.isArray(stored.studies)) {
    section.studies = stored.studies
      .filter(ref => ref && typeof ref.studyId === 'string' && ref.studyId.length > 0)
      .map(ref => ({
        studyId: ref.studyId,
        ...(typeof ref.note === 'string' && ref.note.length > 0 ? { note: ref.note } : {}),
      }))
  }

  if (Array.isArray(stored.games)) {
    section.games = stored.games
      .filter(ref => ref && typeof ref.gameId === 'string' && ref.gameId.length > 0)
      .map(ref => ({
        gameId: ref.gameId,
        ...(typeof ref.ply === 'number' && Number.isFinite(ref.ply)
          ? { ply: Math.max(0, Math.round(ref.ply)) }
          : {}),
        ...(typeof ref.note === 'string' && ref.note.length > 0 ? { note: ref.note } : {}),
      }))
  }

  if (Array.isArray(stored.patternIds)) section.patternIds = readIds(stored.patternIds)
  if (Array.isArray(stored.openingIds)) section.openingIds = readIds(stored.openingIds)
  if (Array.isArray(stored.guideIds)) section.guideIds = readIds(stored.guideIds)

  if (Array.isArray(stored.links)) {
    section.links = stored.links
      .filter(link => link && typeof link.url === 'string' && link.url.length > 0)
      .map(link => ({
        url: link.url,
        title: typeof link.title === 'string' ? link.title : '',
        section: link.section === 'lines' ? 'lines' : 'references',
      }))
  }

  if (typeof stored.note === 'string') section.note = stored.note

  return section
}

/**
 * A section in the shape Firestore will take.
 *
 * Only the fields that are there, trimmed, with the empties dropped — an empty board
 * card, a line of prose nobody wrote, a link with no URL. They are dropped here rather
 * than refused in the editor, because a card you opened and left blank is not worth
 * storing and taking it away under the cursor while you think would be worse.
 */
export function studySectionBody(section: StudySection): StudySection {
  const body: StudySection = { id: section.id, templateId: section.templateId }
  if (section.title?.trim()) body.title = section.title.trim()

  if (section.ideas) {
    body.ideas = section.ideas
      .filter(idea => idea.text.trim().length > 0)
      .map(idea => {
        const next: StudyIdea = { id: idea.id, section: 'overview', text: idea.text.trim() }
        if (idea.side) next.side = idea.side
        if (idea.rank) next.rank = idea.rank
        return next
      })
  }

  if (section.boards) body.boards = section.boards.filter(lineHasContent).map(lineBody)

  if (section.studies) {
    body.studies = section.studies
      .filter(ref => ref.studyId.length > 0)
      .map(ref => {
        const next: StudyRef = { studyId: ref.studyId }
        if (ref.note && ref.note.trim().length > 0) next.note = ref.note.trim()
        return next
      })
  }

  if (section.games) {
    body.games = section.games
      .filter(ref => ref.gameId.length > 0)
      .map(ref => {
        const next: ModelGameRef = { gameId: ref.gameId }
        if (typeof ref.ply === 'number' && Number.isFinite(ref.ply)) {
          next.ply = Math.max(0, Math.round(ref.ply))
        }
        if (ref.note && ref.note.trim().length > 0) next.note = ref.note.trim()
        return next
      })
  }

  if (section.patternIds) {
    body.patternIds = [...new Set(section.patternIds.filter(id => id.length > 0))]
  }
  if (section.openingIds) {
    body.openingIds = [...new Set(section.openingIds.filter(id => id.length > 0))]
  }
  if (section.guideIds) {
    body.guideIds = [...new Set(section.guideIds.filter(id => id.length > 0))]
  }

  if (section.links) {
    body.links = section.links
      .filter(link => link.url.trim().length > 0)
      .map(link => ({
        url: link.url.trim(),
        title: link.title.trim(),
        section: link.section ?? 'references',
      }))
  }

  if (typeof section.note === 'string') body.note = section.note.trim()

  return body
}

/**
 * A prose section as the one text it is written in.
 *
 * It was a list of boxes, so the lines written there are read as bullets, and a box holding
 * a title with a list under it as a bullet with its own below. They become the text the
 * first time it is edited, which is what `withProse` does.
 */
export function proseText(section: StudySection): string {
  const lines = (section.ideas ?? [])
    .filter(idea => idea.text.trim().length > 0)
    .map(idea => `- ${idea.text.trim().replace(/^- /, '').replace(/\n/g, '\n  ')}`)
  return [section.note, lines.join('\n')].filter(Boolean).join('\n')
}

export function withProse(section: StudySection, note: string): StudySection {
  const next: StudySection = { ...section, note }
  delete next.ideas
  return next
}

/** How much a section has in it — what its heading folds down to. */
export function sectionCount(section: StudySection): number {
  return (
    (section.ideas?.filter(idea => idea.text.trim().length > 0).length ?? 0) +
    (section.boards?.length ?? 0) +
    (section.studies?.length ?? 0) +
    (section.games?.length ?? 0) +
    (section.patternIds?.length ?? 0) +
    (section.openingIds?.length ?? 0) +
    (section.guideIds?.length ?? 0) +
    (section.links?.length ?? 0) +
    (section.note && section.note.trim().length > 0 ? 1 : 0)
  )
}

/** The lines of one prose section, narrowed to the column they are drawn in. */
export function sectionIdeas(
  section: StudySection,
  side?: Color,
  rank?: IdeaRank,
): StudyIdea[] {
  return (section.ideas ?? []).filter(
    idea =>
      (side === undefined || idea.side === side) &&
      (rank === undefined || (idea.rank ?? 'main') === rank),
  )
}

/** A line of a prose section, with the column it belongs to already on it. */
export function emptySectionIdea(side?: Color, rank?: IdeaRank): StudyIdea {
  const idea: StudyIdea = { id: newSectionId(), section: 'overview', text: '' }
  if (side) idea.side = side
  if (rank) idea.rank = rank
  return idea
}
