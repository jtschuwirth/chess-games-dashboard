import { SEVERITY_MARK } from './bands'
import { settings, type Severity } from './settings'
import { tagGroupOf, tagIds, tagName, type TagGroup } from './tags'
import type {
  Color,
  GameRecord,
  GameReview,
  MistakeRepeat,
  MoveNote,
  PlanOutcome,
  ProposedMove,
  ReviewedMistake,
  StoredAnalysis,
} from '@/types/chess'

/**
 * A review names one to three moves. The cap is the whole method: a post-mortem that
 * blames every move explains nothing, so you are forced to pick the moves that
 * actually decided the game.
 */
/**
 * There is no cap on how many moves a review takes apart, and there was.
 *
 * Three, on the reasoning that a post-mortem blaming every move explains nothing. That
 * is a good rule about a *bad* game and the wrong rule for the app: a long game you
 * actually played well has more than three moves worth explaining, and the cap did not
 * stop you writing a weak review — it stopped you writing the fourth entry of a strong
 * one. The thing it was really protecting against is a review of fifteen entries, and
 * nobody writes one of those by accident.
 *
 * What stays is everything that made the cap bearable, and those are the parts that
 * were doing the work anyway: `repeats` still folds one idea missed four times into one
 * entry, and the moves offered are still the ones the engine marked. The count in the heading reads as a
 * count now rather than as a quota.
 */

/**
 * Which group a tag belongs to, under the account's own vocabulary.
 *
 * The vocabulary moved to `lib/tags.ts` and onto the user document when it stopped being
 * the app's list and became yours. This stays here because everything that *counts* tags
 * is here, and it is one line: the group is derived at read time, never stored on a
 * review, so re-filing a tag re-files every entry already carrying it.
 */
export function tagGroup(tag: string, patternTags?: Set<string>, groups?: TagGroup[]): string {
  return tagGroupOf(tag, patternTags, groups)
}

/**
 * The proposed lines of an entry, whichever shape they were stored in. This field has
 * had three: a plain SAN string, then `{ san, why }`, now `{ line, why }`. Firestore
 * keeps what it was given, so each older shape is converted on read rather than
 * migrated, the same way pre-game ratings and the variation tree are derived.
 */
export function betterMovesOf(mistake: ReviewedMistake): ProposedMove[] {
  return (mistake.betterMoves ?? []).map(move => {
    if (typeof move === 'string') return { line: [move], why: '' }

    const legacy = move as ProposedMove & { san?: string }
    if (Array.isArray(legacy.line)) {
      const read: ProposedMove = { line: legacy.line, why: legacy.why ?? '' }
      // the text as typed, on a row whose moves did not all parse
      if (typeof legacy.text === 'string') read.text = legacy.text
      // a line you ruled out; absent on everything written before it could be said
      if (legacy.rejected === true) read.rejected = true
      return read
    }
    return { line: legacy.san ? [legacy.san] : [], why: legacy.why ?? '' }
  })
}

/** The text a row shows: what you typed where that was kept, else the line itself. */
export function proposedText(move: ProposedMove): string {
  return move.text ?? move.line.join(' ')
}

/**
 * Whether a proposed line is worth storing.
 *
 * Anything written counts — the moves, the reason, or text that does not parse yet.
 * Only a row nobody touched is dropped, which is the rule an unfilled exercise and an
 * empty template day already follow.
 */
export function proposedHasContent(move: ProposedMove): boolean {
  return move.line.length > 0 || move.why.trim().length > 0 || (move.text ?? '').trim().length > 0
}

/**
 * The move a line actually commits you to.
 *
 * It is what a drill asks for and what a line is filed under — the rest of the line is
 * still read now, but only the first move is a decision you get to make.
 */
export function firstMoveOf(move: ProposedMove): string | null {
  return move.line[0] ?? null
}

/**
 * The key a verdict is filed under: the position it was played from, and the move.
 *
 * It was `ply:san` of a line's *first* move, because only the first move was judged —
 * everything after it depends on the opponent playing along. That is still true of
 * what the line **commits** you to, and it was the wrong thing to hang a reading on:
 * a plan is wrong if it goes wrong at move four, and the form said nothing about move
 * four. Every ply is read now, so the key has to tell two plies of one line apart.
 *
 * The position rather than the ply, because that is what the reading is actually of —
 * so the same move reached by two rows, or by two entries, is judged once.
 */
export function verdictKey(fenBefore: string, san: string): string {
  return `${fenBefore}|${san}`
}

/** Each ply of a line with the position it was played from, which is what is judged. */
export function lineSteps(
  fenBefore: string,
  line: string[],
  fens: string[],
): { san: string; before: string; after: string }[] {
  return line.map((san, at) => ({
    san,
    before: at === 0 ? fenBefore : fens[at - 1],
    after: fens[at],
  }))
}

/**
 * The lines you said you would play, as against the ones you ruled out.
 *
 * The distinction only matters where a line is treated as *your answer* — the drill,
 * and anything asking what you should have played. Everywhere a line is simply shown,
 * a rejected one is worth showing: "Nc6 loses to Bxd4" is the half of the calculation
 * you got right.
 */
export function playableMoves(moves: ProposedMove[]): ProposedMove[] {
  return moves.filter(move => move.rejected !== true && move.line.length > 0)
}

/**
 * A game counts as reviewed once you have written something about it — entries, or
 * just a note. A game where nothing went wrong still deserves to be marked as looked
 * at, otherwise it keeps coming back as unfinished business.
 */
export function hasReview(game: GameRecord): boolean {
  const review = game.review
  if (!review) return false
  return (
    writtenMistakes(review).length > 0 ||
    review.notes.trim().length > 0 ||
    moveNotesOf(review).length > 0
  )
}

/**
 * An engine reading turned into your frame.
 *
 * `analyzePosition` scores for the side to move, so a reading taken at the position
 * before a move comes back in the frame of whoever plays that move — yours on your
 * move, your opponent's on theirs. Everything stored here and every rule that reads it
 * is in your frame, so theirs is flipped.
 *
 * It is a named function with two callers rather than a minus sign written out twice.
 * Sign conventions are what this codebase has got wrong before — the lichess rating
 * diff, the clock alignment — and both times it was the same shape of mistake: one
 * reader assuming a frame the writer did not mean.
 */
export function fromMover(cp: number, yours: boolean): number {
  return yours ? cp : -cp
}

/**
 * How many plies the next press reveals.
 *
 * One the first time — their reply to the move you played, which is the whole question
 * — and a pair after that: your best answer and what they do about it. A pair, because
 * "what do I even do then" is half of why a move is a mistake, and a single ply would
 * leave the answer hanging on your own move every other press.
 */
export function refutationStep(shown: number): number {
  return shown === 0 ? 1 : 2
}

/**
 * The notes written on individual moves, normalised on read.
 *
 * Same habit as `betterMovesOf` and `repeatsOf`: reviews written before move notes
 * existed have no field, and nothing downstream should have to know that.
 */
export function moveNotesOf(review: GameReview | undefined): MoveNote[] {
  return review?.moveNotes ?? []
}

/** The answers to "was it the right plan?", a fixed few so they can be counted. */
export const PLAN_OUTCOMES: { value: PlanOutcome; label: string }[] = [
  { value: 'right', label: 'Right plan' },
  { value: 'other', label: 'Another plan was better' },
]

/**
 * Whether a note says anything. An entry with no text, no tag and no line is one you
 * started and left — dropped on save rather than refused in the form, the same way a
 * pattern drops an example you never filled in.
 */
export function noteHasContent(note: MoveNote): boolean {
  return (
    note.note.trim().length > 0 ||
    note.outcome !== undefined ||
    Boolean(note.hindsight?.trim()) ||
    note.tags.length > 0 ||
    note.alternatives.some(proposedHasContent)
  )
}

/**
 * The entries that describe a trainable pattern. A move marked unreasonable is left
 * out: the engine's objection stands, but there is nothing to practise, and counting
 * it would inflate whatever tag happens to sit on it.
 */
/**
 * A move with nothing written on it, starred or not. It can be saved, since no field of an
 * entry is required, but it is not a review: the game does not read as looked at and the
 * drill does not count it as written up. A star on it still deals it as a starred move.
 */
export function isBlank(mistake: ReviewedMistake): boolean {
  return (
    !mistake.unreasonable &&
    !mistake.intent?.trim() &&
    !mistake.cause.trim() &&
    !mistake.signal.trim() &&
    mistake.tags.length === 0 &&
    linksOf(mistake) === 0 &&
    betterMovesOf(mistake).length === 0 &&
    repeatsOf(mistake).length === 0
  )
}

/** How many patterns and studies an entry links to. */
export function linksOf(mistake: ReviewedMistake): number {
  return (mistake.patternIds?.length ?? 0) + (mistake.studyIds?.length ?? 0)
}

/** The entries that are a write-up, blank ones left out. */
export function writtenMistakes(review: GameReview | undefined): ReviewedMistake[] {
  return (review?.mistakes ?? []).filter(mistake => !isBlank(mistake))
}

export function trainableMistakes(review: GameReview | undefined): ReviewedMistake[] {
  return (review?.mistakes ?? []).filter(mistake => !mistake.unreasonable)
}

/**
 * The moves an entry covers besides its own, normalised on read.
 *
 * Same habit as `betterMovesOf` and the pre-game ratings: reviews written before repeats
 * existed have no field, and they are not wrong for lacking one.
 */
export function repeatsOf(mistake: ReviewedMistake): MistakeRepeat[] {
  return mistake.repeats ?? []
}

/**
 * Every ply a review speaks about: the entries, everything they cover, and the moves
 * you noted. The move list marks these, and a move you wrote a note on is one the
 * review speaks about as much as one you took apart.
 */
export function reviewedPlies(review: GameReview | undefined): Set<number> {
  const plies = new Set<number>()
  for (const mistake of writtenMistakes(review)) {
    plies.add(mistake.ply)
    for (const repeat of repeatsOf(mistake)) plies.add(repeat.ply)
  }
  for (const note of moveNotesOf(review)) plies.add(note.ply)
  return plies
}

/**
 * Tags a game contributes to the pattern counts, de-duplicated within the game.
 *
 * A repeat adds nothing here, which is the point of it being a repeat: four moves of one
 * idea you did not see is one thing to train, and counting it four times would let a
 * single bad evening outweigh a month.
 */
export function tagsOf(game: GameRecord): string[] {
  const tags = new Set<string>()
  for (const mistake of trainableMistakes(game.review)) {
    for (const tag of mistake.tags) tags.add(tag)
  }
  return [...tags]
}

/**
 * Tags written on your reviews that the vocabulary does not offer, worst first.
 *
 * This used to feed the review form, where it was the free-text escape hatch offering
 * your own inventions back to you — and so the thing that let the vocabulary drift. It
 * feeds the maintainer instead: the same list, read as a question rather than an answer.
 * These are the tags with nowhere to live, each one either worth filing under a group or
 * worth leaving in the past.
 *
 * Both mistakes and move notes, because a tag invented on a note counts the same.
 */
export function unfiledTags(
  games: GameRecord[],
  groups?: TagGroup[],
  patternTags?: Set<string>,
): { tag: string; count: number }[] {
  const offered = tagIds(groups)
  const counts = new Map<string, number>()

  const add = (written: string[]) => {
    for (const tag of written) {
      if (offered.has(tag) || patternTags?.has(tag)) continue
      counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
  }

  for (const game of games) {
    for (const mistake of game.review?.mistakes ?? []) add(mistake.tags)
    for (const note of moveNotesOf(game.review)) add(note.tags)
  }

  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
}

export interface TagTally {
  /** The stored id: what reviews carry, and what a `?tag=` link names. */
  tag: string
  /** What it is called now. The id is the identity; this is the only thing to print. */
  name: string
  group: string
  /** How many entries carry this tag. */
  count: number
  /** How many games — a tag twice in one game is one game. */
  games: number
  /** Results of the games carrying it, so a frequent tag that costs nothing shows up. */
  losses: number
}

/** The mistake database: which ideas keep appearing, worst first. */
export function aggregateTags(
  games: GameRecord[],
  patternTags?: Set<string>,
  groups?: TagGroup[],
): TagTally[] {
  const counts = new Map<string, { count: number; games: Set<string>; losses: number }>()

  for (const game of games) {
    for (const mistake of trainableMistakes(game.review)) {
      for (const tag of mistake.tags) {
        const entry = counts.get(tag) ?? { count: 0, games: new Set<string>(), losses: 0 }
        entry.count++
        if (!entry.games.has(game.id)) {
          entry.games.add(game.id)
          if (game.result === 'loss') entry.losses++
        }
        counts.set(tag, entry)
      }
    }
  }

  return [...counts.entries()]
    .map(([tag, entry]) => ({
      tag,
      name: tagName(tag, groups),
      group: tagGroup(tag, patternTags, groups),
      count: entry.count,
      games: entry.games.size,
      losses: entry.losses,
    }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
}

export interface ReviewSummary {
  /** Games in the slice carrying a review. */
  reviewed: number
  /** Analysed games with a blunder or mistake and no review yet. */
  waiting: number
  /** Entries written, trainable ones only. */
  mistakes: number
  /** Entries you marked as beyond reasonable reach. */
  unreasonable: number
  /** Trainable entries carrying no tag, which contribute nothing to the counts. */
  untagged: number
}

export function reviewSummary(games: GameRecord[]): ReviewSummary {
  let reviewed = 0
  let mistakes = 0
  let unreasonable = 0
  let untagged = 0

  for (const game of games) {
    if (!hasReview(game)) continue
    reviewed++

    for (const mistake of game.review?.mistakes ?? []) {
      if (mistake.unreasonable) unreasonable++
      else {
        mistakes++
        if (mistake.tags.length === 0) untagged++
      }
    }
  }

  return { reviewed, waiting: reviewQueue(games).length, mistakes, unreasonable, untagged }
}

/**
 * Games the engine flagged and you have not taken apart yet, heaviest first. This is
 * what turns an analysis run into a reading list: the engine says where to look, the
 * review says why it happened.
 */
export function reviewQueue(games: GameRecord[]): GameRecord[] {
  return games
    .filter(game => !hasReview(game) && engineFindings(game) > 0)
    .sort((a, b) => engineFindings(b) - engineFindings(a) || b.playedAt - a.playedAt)
}

function engineFindings(game: GameRecord): number {
  const analysis = game.analysis
  if (!analysis) return 0
  // a blunder is worth more attention than a mistake, so it sorts first
  return analysis.blunders * 10 + analysis.mistakes
}

/**
 * The marks worth putting on screen, and the only moves offered up for review.
 *
 * `!` and `!!` are out because they only mean the move matched the engine's first
 * choice, which is true of most book moves. `?!` is out for a sharper reason: it is
 * precisely the tag `classifyMove` gives a costly move whose *context* says it did not
 * matter — you were still winning easily afterwards, or already lost. +12.4 to +9.8 is
 * a `?!`, and there is nothing in it to study. What is left is what the thresholds
 * judged to have actually cost something.
 */
export const FAULT_TAGS = ['??', '?']

/**
 * Whether a mark is one you want to see.
 *
 * It used to be a fixed list of two. Now the grade comes from the band a move fell out
 * of, so an inaccuracy is a move the position excused rather than a move that cost a
 * little — and whether that is worth looking at is a matter of taste. `marks` on the
 * account decides; the default is still `??` and `?`, which is what it has always shown.
 */
export function isFault(tag: string, marks = settings().marks): boolean {
  const severity = (Object.keys(SEVERITY_MARK) as Severity[]).find(
    key => SEVERITY_MARK[key] === tag,
  )
  return severity !== undefined && marks.includes(severity)
}

/**
 * What colour a mark is written in: `??` red, `?` amber, `?!` muted, anything else plain.
 *
 * One map, because the marks are a severity scale and a scale only works if it means the
 * same thing everywhere. It was copied into two components and hardcoded in two more, and
 * both hardcodes were wrong in opposite directions.
 */
const MARK_COLOR: Record<string, string> = {
  '??': 'text-loss',
  '?': 'text-mistake',
  '?!': 'text-ink-3',
}

export function markColor(tag: string | null | undefined): string {
  return (tag && MARK_COLOR[tag]) || 'text-ink-3'
}

/**
 * The same scale drawn as a filled badge rather than written as ink.
 *
 * Beside `MARK_COLOR` rather than in the board, for the reason that map exists at all:
 * the marks are a severity scale and a scale only works if it means the same thing
 * everywhere. The colours are a step stronger than the text ones because these sit on a
 * light board square rather than on a dark panel, and the ink is whichever of white or
 * near-black reads on the fill — a chip you cannot read the mark on is a coloured dot.
 */
const MARK_BADGE: Record<string, { fill: string; ink: string; label: string }> = {
  '??': { fill: '#e04b43', ink: '#ffffff', label: 'blunder' },
  '?': { fill: '#e0a23c', ink: '#1c1917', label: 'mistake' },
  '?!': { fill: '#a1a1aa', ink: '#1c1917', label: 'inaccuracy' },
}

export function markBadge(tag: string | null | undefined) {
  return (tag && MARK_BADGE[tag]) || null
}

export interface MistakeCandidate {
  ply: number
  san: string
  moveNumber: number
  cpBefore: number
  cpAfter: number
  cpLoss: number
  tag: string
}

/** The engine's own objections, worst first — the moves offered up for review. */
export function candidateMoves(analysis: StoredAnalysis | undefined): MistakeCandidate[] {
  return (analysis?.moves ?? [])
    .filter(move => isFault(move.tag))
    .sort((a, b) => b.cpLoss - a.cpLoss)
    .map(move => ({
      ply: move.ply,
      san: move.san,
      moveNumber: move.moveNumber,
      cpBefore: move.cpBefore,
      cpAfter: move.cpAfter,
      cpLoss: move.cpLoss,
      tag: move.tag,
    }))
}

/**
 * Formats a number already in White's frame: +1.8, −0.4, +M. Stored evaluations are
 * *not* in that frame, so reach for `formatEval` instead — this one is the plain
 * formatter underneath it.
 */
export function formatCp(cp: number | null): string {
  if (cp === null) return '—'
  if (Math.abs(cp) >= 9000) return cp > 0 ? '+M' : '−M'

  const pawns = cp / 100
  const shown = Math.abs(pawns).toFixed(1)
  // a couple of centipawns either way rounds to nothing, and "−0.0" reads as a bug
  const sign = shown === '0.0' ? '' : pawns > 0 ? '+' : '−'
  return `${sign}${shown}`
}

/**
 * An evaluation as a board shows it: positive favours White, negative favours Black,
 * whichever side you played.
 *
 * Everything stored is from *your* point of view, because that is what the classifier
 * reasons about — `cpLoss` has to mean what you gave away, and the guards in
 * `classifyMove` ask whether *you* were already lost. But a Black player reading −2.2
 * on a board reads "I am winning", so showing a stored number raw inverts its meaning
 * for half of your games. The sign is flipped here, at the point of display, and
 * nowhere else.
 */
export function formatEval(cp: number | null, color: Color): string {
  if (cp === null) return '—'
  return formatCp(color === 'white' ? cp : -cp)
}

/**
 * How much of a card is filled in, for reading a review without opening every move of it.
 * `answers` is each question it asks, with whether it has an answer.
 */
export function howWritten(
  answers: Answers,
  { tags, line }: { tags: boolean; line: boolean },
): { label: string; full: boolean; missing: string[] } {
  const missing = answers.filter(([, answered]) => !answered).map(([question]) => question)
  const answered = answers.length - missing.length
  const label =
    missing.length === 0
      ? 'Written up'
      : answered > 0
        ? `${answered} of ${answers.length} answered`
        : tags && line
          ? 'Tags and a line'
          : tags
            ? 'Tags only'
            : line
              ? 'Line only'
              : 'Empty'
  return { label, full: missing.length === 0, missing }
}

type Answers = [question: string, answered: boolean][]

/** The questions a mistake asks, and which have an answer. */
export function mistakeAnswers(entry: Pick<ReviewedMistake, 'intent' | 'cause' | 'signal'>): Answers {
  return [
    ['Why did I play it?', Boolean(entry.intent?.trim())],
    ['Why is it a mistake?', Boolean(entry.cause.trim())],
    ['What could I have seen?', Boolean(entry.signal.trim())],
  ]
}

/** The same for a note, which asks for the plan on your own move only. */
export function noteAnswers(note: Pick<MoveNote, 'note' | 'outcome' | 'hindsight'>, yours: boolean): Answers {
  const written = Boolean(note.note.trim())
  if (!yours) return [['What did they do here?', written]]
  const answers: Answers = [
    ['What was my plan?', written],
    ['Was it the right plan?', note.outcome !== undefined],
  ]
  // a right plan needs no reason; a better one does
  if (note.outcome === 'other') answers.push(['Why, looking back?', Boolean(note.hindsight?.trim())])
  return answers
}

/**
 * How much of a whole game is written, for a list of games: null when it has no review.
 *
 * One move written up in full is enough, since one deep analysis a game is the method.
 * `detail` counts its moves by how far each got.
 */
export function gameWritten(game: GameRecord): { label: string; full: boolean; detail: string } | null {
  if (!hasReview(game)) return null
  const review = game.review
  const mistakes = writtenMistakes(review)
  const notes = moveNotesOf(review)
  const asked = [
    ...mistakes.filter(entry => !entry.unreasonable).map(mistakeAnswers),
    ...notes.map(note => noteAnswers(note, (note.ply % 2 === 0) === (game.color === 'white'))),
  ]
  const full = asked.filter(answers => answers.every(([, answered]) => answered)).length
  const started = asked.filter(answers => answers.some(([, answered]) => answered)).length - full
  const bare = asked.length - full - started
  const hard = mistakes.length + notes.length - asked.length
  const gameNote = Boolean(review?.notes.trim())
  const tagged = [...mistakes, ...notes].some(entry => entry.tags.length > 0)

  return {
    full: full > 0,
    label: full > 0 ? 'Written up' : started > 0 ? 'Part written' : gameNote ? 'Note only' : tagged ? 'Tags only' : 'No text',
    detail: [
      full > 0 && `${full} written up`,
      started > 0 && `${started} part written`,
      bare > 0 && `${bare} without text`,
      hard > 0 && `${hard} hard to find`,
      gameNote && 'a note on the game',
    ]
      .filter(Boolean)
      .join(', '),
  }
}

/**
 * The rows of a write-up with a move of their lines taken out, and everything after it.
 * A line that starts with that move goes whole, its reason with it.
 */
export function withoutMove<Row extends { input: string }>(
  rows: Row[],
  /** The line down to the move being removed, from the position the rows are played from. */
  cut: string[],
  lineOf: (input: string) => string[],
): Row[] {
  return rows.flatMap(row => {
    const line = lineOf(row.input)
    if (cut.length === 0 || !cut.every((san, at) => line[at] === san)) return [row]
    return cut.length === 1 ? [] : [{ ...row, input: line.slice(0, cut.length - 1).join(' ') }]
  })
}

/**
 * A line put into the rows of a write-up: the first empty row, or a new one at the end.
 *
 * A line already there is not added twice. It takes the kind it was just given, which is
 * how a line you would play becomes one you ruled out without finding its row.
 */
export function withLine<Row extends { input: string; why: string; rejected?: boolean }>(
  rows: Row[],
  line: string,
  rejected = false,
): (Row | { input: string; why: string; rejected: boolean })[] {
  const moves = (input: string) => input.replace(/\d+\.+/g, ' ').trim().split(/[\s,]+/).join(' ')
  const same = rows.findIndex(row => moves(row.input) === moves(line))
  if (same !== -1) return rows.map((row, at) => (at === same ? { ...row, rejected } : row))

  const empty = rows.findIndex(row => row.input.trim().length === 0)
  if (empty === -1) return [...rows, { input: line, why: '', rejected }]
  return rows.map((row, at) => (at === empty ? { ...row, input: line, rejected } : row))
}
