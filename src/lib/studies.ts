/**
 * Studies: the written-up thing itself, composed of what is already on disk.
 *
 * `lib/study.ts` holds the *body* — the sections, the ideas, the links — which was
 * written when a study was a field on a saved opening line and is unchanged here. This
 * module is the document around it: what kind of thing it is about, which saved lines it
 * covers, which patterns apply, which other studies it runs into, and which model games
 * show it played.
 *
 * Nothing here stores a second copy of anything. A study is a name, a kind, some prose
 * and five lists of ids, and every figure on its page — how the games went, which
 * variations sit under the line, which studies lead *here* — is read off the collections
 * those ids point into. That is the rule the opening write-up was built on, and it is
 * what lets one isolated-queen's-pawn study serve the Panov, the Queen's Gambit and the
 * Nimzo rather than being typed out three times.
 */
import { emptyStudy, normalizeStudy, studyBody } from './study'
import { readTags } from './study-tags'
import { lineBody, lineHasContent, normalizeLine } from './pattern'
import { normalizeStudySection, studySectionBody } from './study-sections'
import type {
  ModelGameRef,
  PatternLine,
  NewStudyRecord,
  OpeningColor,
  StudyKind,
  StudyRecord,
  StudyRef,
  StudySection,
  StudySectionKind,
  StudySectionTemplate,
} from '@/types/chess'

export const STUDY_KINDS: StudyKind[] = ['opening', 'structure', 'endgame', 'theme']

export const STUDY_KIND_LABEL: Record<StudyKind, string> = {
  opening: 'Opening',
  structure: 'Structure',
  endgame: 'Endgame',
  theme: 'Theme',
}

/**
 * What each kind is for, as the tooltip on its chip.
 *
 * The one distinction worth a sentence is opening against structure, because that is the
 * one the whole section turns on: an opening study names move orders, and a structure
 * study is pointed *at* by the openings that reach it.
 */
export const STUDY_KIND_HINT: Record<StudyKind, string> = {
  opening: 'A move order — the saved lines it covers, and the games that reached them',
  structure:
    'A position type several openings run into: an isolated queen’s pawn, a Carlsbad',
  endgame: 'An ending: rook and pawn, two bishops, a theoretical draw',
  theme: 'An idea that is neither a move order nor a structure — attacking a castled king',
}

/**
 * A kind off the query string, or null.
 *
 * Checked against the list rather than cast, the rule the shape filter and the pattern
 * finder both follow: a hand-typed URL must not be able to invent a category the screen
 * cannot draw.
 */
export function readStudyKind(raw: string | null | undefined): StudyKind | null {
  return raw && (STUDY_KINDS as string[]).includes(raw) ? (raw as StudyKind) : null
}

/**
 * A study with nothing written in it yet. A function, so no two callers share an array.
 *
 * `format` decides which page it opens on, and a new one is always `sections`: it is a
 * name, a line saying what it is for and nothing else, and the sections you add are what
 * it turns out to be. `kind` and `color` are left at the values that claim least, because
 * a sections study does not read them — they are what a fixed study was filed under, and
 * what the tags replaced.
 */
export function newStudy(fields: {
  name: string
  description: string
  tags?: string[]
  /** The saved line it is about, where it was started from one. */
  openingId?: string
  createdAt: number
}): NewStudyRecord {
  return {
    name: fields.name.trim(),
    kind: 'theme',
    color: 'any',
    description: fields.description.trim(),
    openingIds: fields.openingId ? [fields.openingId] : [],
    patternIds: [],
    related: [],
    games: [],
    examples: [],
    body: emptyStudy(),
    createdAt: fields.createdAt,
    format: 'sections',
    tags: readTags(fields.tags ?? []),
    sections: [],
  }
}

/** Re-exported from where the vocabulary lives, which patterns share. */
export { readTags }

/** The study with a tag added, or taken off if it is already there. */
export function toggleTag(study: NewStudyRecord, tag: string): NewStudyRecord {
  const clean = readTags([tag])[0]
  if (!clean) return study
  return {
    ...study,
    tags: study.tags.includes(clean)
      ? study.tags.filter(entry => entry !== clean)
      : readTags([...study.tags, clean]),
  }
}

/**
 * A study in the shape Firestore will take.
 *
 * Every optional field is set or left out and never assigned `undefined` — an undefined
 * value rejects the whole document rather than the field, which is a save that fails for
 * a reason nothing on screen can explain. The same job `patternBody`, `studyBody` and
 * `planBody` do, in the domain module rather than in `firestore.ts`, so it can be checked
 * without starting Firebase.
 *
 * `updatedAt` is left out deliberately: it is stamped by the writer, so a save can
 * neither forget it nor round-trip a stale one — the plan page's rule, and what lets an
 * unsaved draft be told from one another device has moved past.
 */
export function studyRecordBody(study: NewStudyRecord): NewStudyRecord {
  return {
    name: study.name.trim(),
    kind: study.kind,
    color: study.color,
    description: study.description.trim(),
    openingIds: [...new Set(study.openingIds.filter(id => id.length > 0))],
    patternIds: [...new Set(study.patternIds.filter(id => id.length > 0))],
    related: study.related
      .filter(ref => ref.studyId.length > 0)
      .map(ref => {
        const next: StudyRef = { studyId: ref.studyId }
        if (ref.note && ref.note.trim().length > 0) next.note = ref.note.trim()
        return next
      }),
    games: study.games
      .filter(ref => ref.gameId.length > 0)
      .map(ref => {
        const next: ModelGameRef = { gameId: ref.gameId }
        if (typeof ref.ply === 'number' && Number.isFinite(ref.ply)) {
          next.ply = Math.max(0, Math.round(ref.ply))
        }
        if (ref.note && ref.note.trim().length > 0) next.note = ref.note.trim()
        return next
      }),
    // an empty board card is dropped here rather than refused in the form: a card you
    // opened and left blank is not worth storing, and taking it away under the cursor
    // while you think would be worse
    examples: study.examples.filter(lineHasContent).map(lineBody),
    body: studyBody(study.body),
    createdAt: study.createdAt,
    format: study.format,
    tags: readTags(study.tags),
    // a section whose template is gone is kept rather than dropped: what is in it is
    // prose somebody wrote, and the page offers to take it off rather than deciding
    sections: study.sections.map(studySectionBody),
  }
}

/**
 * Whether two studies differ, which is what "unsaved" means.
 *
 * Compared as JSON through the writer, so what is compared is what would be written —
 * typing a space into the description is not an unsaved change. Both sides are built by
 * the same function, so the key order matches; a hand-written deep equal would be a
 * second definition of what a study is and would rot against this one.
 */
export function studyRecordChanged(a: NewStudyRecord, b: NewStudyRecord): boolean {
  return JSON.stringify(studyRecordBody(a)) !== JSON.stringify(studyRecordBody(b))
}

function readIds(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []
}

/**
 * A stored study in the shape the code expects, whatever shape it was written in.
 *
 * An unknown kind becomes `theme` rather than being dropped: a document whose kind the
 * screen cannot draw is still a study somebody wrote, and `theme` is the kind that claims
 * least about it. That is the opposite of what the *filter* does with an unknown value,
 * for the reason a missing link section is defaulted while an unknown idea section is
 * dropped — losing the document is worse than mis-filing it.
 */
export function normalizeStudyRecord(raw: StudyRecord): StudyRecord {
  const stored = raw as Partial<StudyRecord> & { id: string }
  const colors: string[] = ['white', 'black', 'any']

  return {
    id: stored.id,
    name: typeof stored.name === 'string' ? stored.name : '',
    kind: readStudyKind(stored.kind) ?? 'theme',
    color: colors.includes(stored.color as string) ? (stored.color as OpeningColor) : 'any',
    description: typeof stored.description === 'string' ? stored.description : '',
    openingIds: readIds(stored.openingIds),
    patternIds: readIds(stored.patternIds),
    related: (Array.isArray(stored.related) ? stored.related : [])
      .filter(ref => ref && typeof ref.studyId === 'string' && ref.studyId.length > 0)
      // a study cannot run into itself, and one that said so would draw a row linking to
      // the page you are standing on
      .filter(ref => ref.studyId !== stored.id)
      .map(ref => ({
        studyId: ref.studyId,
        ...(typeof ref.note === 'string' && ref.note.length > 0 ? { note: ref.note } : {}),
      })),
    games: (Array.isArray(stored.games) ? stored.games : [])
      .filter(ref => ref && typeof ref.gameId === 'string' && ref.gameId.length > 0)
      .map(ref => ({
        gameId: ref.gameId,
        ...(typeof ref.ply === 'number' && Number.isFinite(ref.ply)
          ? { ply: Math.max(0, Math.round(ref.ply)) }
          : {}),
        ...(typeof ref.note === 'string' && ref.note.length > 0 ? { note: ref.note } : {}),
      })),
    examples: (Array.isArray(stored.examples) ? stored.examples : [])
      .map(normalizeLine)
      .filter((line): line is PatternLine => line !== null),
    body: normalizeStudy(stored.body),
    createdAt: typeof stored.createdAt === 'number' ? stored.createdAt : 0,
    ...(typeof stored.updatedAt === 'number' ? { updatedAt: stored.updatedAt } : {}),
    // absent reads as `fixed`, which is every study written before sections existed
    format: stored.format === 'sections' ? 'sections' : 'fixed',
    tags: readTags(stored.tags),
    sections: (Array.isArray(stored.sections) ? stored.sections : [])
      .map(normalizeStudySection)
      .filter((section): section is StudySection => section !== null),
  }
}

/* ------------------------------------------------------------------- linking */

/** A toggle for anything held as a flat list of ids — the openings and the patterns. */
export function toggleId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter(entry => entry !== id) : [...list, id]
}

/* -------------------------------------------------------------------- reading */

/** Every saved opening a study is about: the one it was started from, and the ones its sections name. */
export const studyOpeningIds = (study: Pick<StudyRecord, 'openingIds' | 'sections'>): string[] => [
  ...new Set([...study.openingIds, ...study.sections.flatMap(section => section.openingIds ?? [])]),
]

/**
 * The studies that run into this one — the other end of `related`, derived.
 *
 * This is what makes a structure study worth having: the isolated-queen's-pawn page lists
 * the Panov, the Queen's Gambit and everything else that arrives there, carrying the note
 * each of them wrote about how it gets there, and not one of those sentences is stored
 * twice. There are a handful of studies, so reading all of them costs nothing.
 */
export function studiesLeadingTo(
  studies: StudyRecord[],
  studyId: string,
): { study: StudyRecord; note?: string }[] {
  return studies.flatMap(study => {
    const ref = study.related.find(entry => entry.studyId === studyId)
    return ref ? [{ study, ...(ref.note ? { note: ref.note } : {}) }] : []
  })
}

export interface StudyFilters {
  search: string
  /** Only read on the legacy list, where a study is still filed under one of four kinds. */
  kind: StudyKind | null
  /**
   * The tags a study must carry — all of them, not any.
   *
   * All, because tags are how a sections study says what it is and two of them is how you
   * narrow: `opening` and `black` is the question, where either-or would widen the list
   * every time you pressed something.
   */
  tags: string[]
}

export const NO_STUDY_FILTERS: StudyFilters = { search: '', kind: null, tags: [] }

/**
 * Whether a study is in the slice. The search reads the name, the description and the
 * tags, which is where the words you would look for are — "isolani" tends to be in the
 * sentence rather than in the title.
 */
export function matchesStudy(study: StudyRecord, filters: StudyFilters): boolean {
  if (filters.kind && study.kind !== filters.kind) return false
  if (!filters.tags.every(tag => study.tags.includes(tag))) return false

  const needle = filters.search.trim().toLowerCase()
  if (needle.length === 0) return true

  return `${study.name} ${study.description} ${study.tags.join(' ')}`
    .toLowerCase()
    .includes(needle)
}

/**
 * The list in the order it reads: by kind, then by name.
 *
 * Grouped by kind with the kind as a badge rather than under headings to scroll past,
 * which is the patterns finder's own answer — twelve rows is a glance where twelve cards
 * is a screenful.
 */
export function sortStudies(studies: StudyRecord[]): StudyRecord[] {
  return [...studies].sort(
    (a, b) =>
      STUDY_KINDS.indexOf(a.kind) - STUDY_KINDS.indexOf(b.kind) || a.name.localeCompare(b.name),
  )
}

/**
 * The sections list, by name.
 *
 * Not by kind, because a sections study has none: what it is about is its tags, and tags
 * are a list rather than an order — there is no first tag to group by, and grouping by
 * whichever one happened to be typed first would be an order nobody chose. So: by name,
 * and the Tags row is how the list is narrowed.
 */
export function sortStudiesByName(studies: StudyRecord[]): StudyRecord[] {
  return [...studies].sort((a, b) => a.name.localeCompare(b.name))
}

/** How much is in a study, which is what a row in the finder reads under the name. */
export function studySize(study: StudyRecord): {
  ideas: number
  boards: number
  patterns: number
  games: number
  studies: number
  links: number
  sections: number
} {
  return {
    sections: study.sections.length,
    ideas: study.body.ideas.filter(idea => idea.text.trim().length > 0).length,
    boards: study.examples.length,
    patterns: study.patternIds.length,
    games: study.games.length,
    studies: study.related.length,
    links: study.body.links.length,
  }
}

/* --------------------------------------------------------- the fixed panels */

type FixedPanelId =
  | 'overview'
  | 'boards'
  | 'plans'
  | 'patterns'
  | 'leads'
  | 'models'
  | 'openings'
  | 'results'
  | 'lines'
  | 'references'

const panel = (
  id: FixedPanelId,
  kind: StudySectionKind,
  title: string,
  hint: string,
  options: Partial<StudySectionTemplate> = {},
): StudySectionTemplate & { id: FixedPanelId } => ({ ...options, id, kind, title, hint, createdAt: 0 })

/**
 * The panels every study had before a study was made of sections, in the order they read,
 * said as sections so that one page draws both.
 */
export const FIXED_PANELS = [
  panel('overview', 'prose', 'Overview', 'What this is, and what it is trying to get.', {
    placeholder: 'White gives up the centre pawn for pieces and an initiative',
  }),
  panel('boards', 'boards', 'Boards', 'A line or a position to read the rest of this against, pasted as a PGN or a FEN.'),
  panel('plans', 'prose', 'Plans and ideas', 'What each side is trying to do, and what to punish when they get it wrong.', {
    sides: true,
    ranks: true,
    placeholder: 'Push the isolani to d5 at the right moment, or sit on it with Nd4',
  }),
  panel('patterns', 'patterns', 'Patterns here', 'Ideas you have written up as patterns. Link one and it can be drilled there.'),
  panel('leads', 'studies', 'Related studies', 'Other studies worth opening from here, and how they connect.'),
  panel('models', 'models', 'Model games', 'Games showing it played, each opened on the move it is here for.'),
  panel('openings', 'openings', 'Openings', 'The saved lines this covers. Link one and your own games here are read off it.'),
  panel('results', 'results', 'Your games here', 'How the games that reached these lines have gone.'),
  panel('lines', 'links', 'Line studies', 'A lichess study of these lines. Paste a chapter and it plays here on a board.', {
    embed: true,
  }),
  panel('references', 'links', 'References', 'Where else this is written up: a video, a book, an article.'),
]

/** A study written against the fixed panels, read as sections. Nothing about it is stored. */
export function fixedSections(study: NewStudyRecord): StudySection[] {
  const { ideas, links } = study.body
  const content: Record<FixedPanelId, Partial<StudySection>> = {
    overview: { ideas: ideas.filter(idea => idea.section === 'overview') },
    boards: { boards: study.examples },
    plans: { ideas: ideas.filter(idea => idea.section === 'plans') },
    patterns: { patternIds: study.patternIds },
    leads: { studies: study.related },
    models: { games: study.games },
    openings: { openingIds: study.openingIds },
    results: {},
    lines: { links: links.filter(link => link.section === 'lines') },
    references: { links: links.filter(link => link.section === 'references') },
  }
  return FIXED_PANELS.map(({ id }) => ({ id, templateId: id, ...content[id] }))
}

/** One of those sections edited, written back into the fields the study keeps it in. */
export function withFixedSection(study: NewStudyRecord, section: StudySection): NewStudyRecord {
  const { body } = study
  switch (section.id as FixedPanelId) {
    case 'overview':
    case 'plans': {
      const where = section.id as 'overview' | 'plans'
      const mine = (section.ideas ?? []).map(idea => ({ ...idea, section: where }))
      return { ...study, body: { ...body, ideas: [...body.ideas.filter(idea => idea.section !== where), ...mine] } }
    }
    case 'lines':
    case 'references': {
      const where = section.id as 'lines' | 'references'
      const mine = (section.links ?? []).map(link => ({ ...link, section: where }))
      return { ...study, body: { ...body, links: [...body.links.filter(link => link.section !== where), ...mine] } }
    }
    case 'boards':
      return { ...study, examples: section.boards ?? [] }
    case 'patterns':
      return { ...study, patternIds: section.patternIds ?? [] }
    case 'leads':
      return { ...study, related: section.studies ?? [] }
    case 'models':
      return { ...study, games: section.games ?? [] }
    case 'openings':
      return { ...study, openingIds: section.openingIds ?? [] }
    default:
      return study
  }
}
