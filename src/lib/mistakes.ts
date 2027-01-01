/**
 * Every marked move in a slice, as rows you can filter and count.
 *
 * The dashboard answers "how did these games go". This answers the other question: what
 * actually went wrong, one move at a time, and where on the board it keeps happening.
 *
 * **Both new facts are read off the notation rather than by replaying the game.** A SAN
 * already carries the square the move landed on and the piece that moved — `Nxd4` is a
 * knight to d4 — and castling is the only case needing the colour to resolve. Replaying
 * every analysed game to learn the same two things took 1.9 seconds against 2
 * milliseconds for the parse, which is the difference between a page that can re-filter
 * as you type and one that cannot. Checked against a real replay on all 1485 marked
 * moves in the data: the square agreed on every one and so did the piece.
 */
import { THINK_BANDS, isComparable, thinkBandOf } from './accuracy'
import { gamePhases, thinkPerPly, type GamePhase } from './clocks'
import { endingOfBoard, isEndingKey } from './endgame'
import { piecesBefore } from './opening'
import { breadthOf, standingOf, verdictsOf } from './verdict'
import { BREADTHS, STANDINGS, type Breadth, type Standing } from './bands'
import { isBlank, isFault, moveNotesOf, repeatsOf } from './review'
import { ARCS, arcOf, shapeOf, type Arc } from './shape'
import { SEVERITIES, settings, type AnalysisSettings } from './settings'
import { SEVERITY_MARK } from './bands'
import type { Color, GameRecord, MoveVerdict, ReviewedMistake } from '@/types/chess'

/** The pieces a move can be, in the order a board is worth reading them in. */
const THINK_LABELS = THINK_BANDS.map(band => band.label)

export const PIECES = ['p', 'n', 'b', 'r', 'q', 'k'] as const
export type Piece = (typeof PIECES)[number]

/** The pieces that can be gone from a board, which is every one but the king. */
export const BOARD_PIECES = PIECES.filter(piece => piece !== 'k')

export const PIECE_LABEL: Record<Piece, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
}

/**
 * The square a move landed on, read straight off the notation.
 *
 * Everything but castling ends in its destination, including a capture (`exd5`), a check
 * (`Qh5+`) and a promotion (`d8=Q`). Castling names no square at all, so the colour says
 * which one the king reached. Null when the notation is something this cannot read, which
 * a caller drops rather than guessing at.
 */
export function landedOn(san: string, color: Color): string | null {
  const clean = san.replace(/[+#!?]+$/, '')
  if (clean.startsWith('O-O-O') || clean.startsWith('0-0-0')) return color === 'white' ? 'c1' : 'c8'
  if (clean.startsWith('O-O') || clean.startsWith('0-0')) return color === 'white' ? 'g1' : 'g8'

  const match = clean.replace(/=[QRBNqrbn]$/, '').match(/([a-h][1-8])$/)
  return match ? match[1] : null
}

/** Which piece moved. A SAN with no leading piece letter is a pawn move. */
export function pieceMoved(san: string): Piece {
  if (san.startsWith('O-O') || san.startsWith('0-0')) return 'k'
  const first = san[0]
  return ('NBRQK'.includes(first) ? first.toLowerCase() : 'p') as Piece
}

/**
 * Which phase of the game a move was played in, by the label the phase table uses.
 *
 * `moveNumber` on an analysed move is already a count of *your* own moves — ply 4 and
 * ply 5 are both move 3 — which is exactly the quantity the phase ranges are in, so
 * there is nothing to convert. Your own phases, so "where do I go wrong in the opening"
 * is asked in the move numbers you decided the opening runs to.
 *
 * It is the same vocabulary as the dashboard's `Ended in` and a different question:
 * that one asks how long the game lasted, this one asks when the move was played. Null
 * when the phases do not reach it, which only a hand-edited first boundary can produce.
 */
export function phaseOfMove(moveNumber: number, phases: GamePhase[]): string | null {
  return phases.find(phase => moveNumber >= phase.from && moveNumber <= phase.to)?.label ?? null
}

/**
 * What the moves filter asks about one move, wherever the move is listed.
 *
 * The mistakes page lists marked moves and the drill deals positions, and both ask the
 * same questions of them — so both carry these, and one filter reads either. A fact this
 * move has no answer to is null, and an active row drops it rather than guessing.
 */
export interface MoveFacts {
  /** The engine's mark, or null on a move it did not mark. */
  tag: string | null
  square: string | null
  piece: Piece | null
  /** What you had and what they had when it was played: `rp-r`. */
  board: string
  phase: string | null
  thinkBand: string | null
  stood: Standing | null
  breadth: Breadth | null
  /** What became of the game, read off its eval graph. */
  arc: Arc | null
  /** Written up: an entry with something in it, not only a star. */
  reviewed: boolean
  starred: boolean
  /** Marked hard to find — no clear way you could have seen it. */
  hard: boolean
  /** The tags its write-up carries, by id. Empty when it has none or no write-up. */
  tags: string[]
}

/**
 * The facts of every move of one game, with what is per game read once.
 *
 * `shapeOf` walks the whole eval series and `verdictsOf` maps over every verdict, so a
 * game contributing five moves pays for them once rather than five times.
 */
export function gameFacts(game: GameRecord, config: AnalysisSettings = settings()) {
  const phases = gamePhases(config)
  const spent = thinkPerPly(game)
  const boards = piecesBefore(game.moves)
  const yours = (board: string) => (game.color === 'white' ? board : board.split('-').reverse().join('-'))
  const verdicts = verdictsOf(game, config)
  const shape = shapeOf(game, config)
  const arc = shape ? arcOf(shape, game.result, config) : null
  /*
   * An entry speaks for its repeats too, so a repeat ply reads as the entry it belongs to;
   * and a note on a move carries tags of its own, which are tags on that move all the same.
   */
  const entries = new Map<number, ReviewedMistake>()
  for (const entry of game.review?.mistakes ?? []) {
    entries.set(entry.ply, entry)
    for (const repeat of repeatsOf(entry)) if (!entries.has(repeat.ply)) entries.set(repeat.ply, entry)
  }
  const noteTags = new Map<number, string[]>()
  for (const note of moveNotesOf(game.review)) {
    noteTags.set(note.ply, [...(noteTags.get(note.ply) ?? []), ...note.tags])
  }

  return (ply: number, san: string, tag: string | null, cpBefore: number | null) => {
    const think = spent?.[ply] ?? null
    const reading = readingAt(verdicts, ply)
    const entry = entries.get(ply)
    return {
      tag,
      square: landedOn(san, game.color),
      piece: san ? pieceMoved(san) : null,
      board: yours(boards[ply] ?? ''),
      phase: phaseOfMove(Math.floor(ply / 2) + 1, phases),
      thinkBand: think === null ? null : thinkBandOf(think),
      stood: cpBefore === null ? null : standingOf(cpBefore, config),
      breadth: reading ? breadthOf(reading.holds, reading.looked) : null,
      arc,
      reviewed: Boolean(entry && !isBlank(entry)),
      starred: entry?.starred === true,
      hard: entry?.unreasonable === true,
      tags: [...new Set([...(entry?.tags ?? []), ...(noteTags.get(ply) ?? [])])],
      think,
      verdict: reading,
    }
  }
}

export interface MistakeRow extends MoveFacts {
  game: GameRecord
  ply: number
  moveNumber: number
  san: string
  /** `?`, `??`, or `?!` where the account shows inaccuracies. */
  tag: string
  cpBefore: number
  cpAfter: number
  /** The square it landed on, as played. */
  square: string
  piece: Piece
  /** The phase of the game it was played in, by the phase table's own label. */
  phase: string | null
  /**
   * The band you were standing in before you played it.
   *
   * Read off `cpBefore`, which every marked move carries — so unlike the second pass's
   * reading this is known for all of them. It is the axis the verdict is named from and
   * the one the page could not narrow by: "every mistake I made while winning" was a
   * question you had to leave the app to ask.
   */
  stood: Standing
  /** Seconds spent on the move, or null where the game carries no clock readings. */
  think: number | null
  /** Which think-time band that falls in, by the band's own label. */
  thinkBand: string | null
  /**
   * The second pass's reading of this move, where it has read it.
   *
   * Null covers two cases that look the same on a row and are not: a move nobody has
   * read yet, and one whose reading you threw out. Both mean "no verdict to show", and
   * the panel says how many of the first there are rather than letting a mostly-empty
   * column read as the second pass having found nothing.
   *
   * Derived, not stored — `verdictsOf` re-makes the judgement from the measurements on
   * every read, so a band moved in the settings renames these with no engine run. It is
   * cheap: a map over the few verdicts a game has, with no replay of the game.
   */
  verdict: MoveVerdict | null
}

/**
 * Every marked move in these games, newest game first.
 *
 * "Marked" is whatever the account counts as a fault, which is `isFault` and therefore
 * the `marks` setting — so turning inaccuracies on fills this page as it fills the move
 * list. A move whose notation names no square is dropped rather than guessed at; none
 * exist in the data, and one would be a hand-edited document rather than a real game.
 */
export function mistakeRows(
  games: GameRecord[],
  config: AnalysisSettings = settings(),
): MistakeRow[] {
  const rows: MistakeRow[] = []

  for (const game of games) {
    const marked = (game.analysis?.moves ?? []).filter(move => isFault(move.tag))
    if (marked.length === 0) continue

    // read once per game, and only for a game with something to say
    const factsAt = gameFacts(game, config)

    for (const move of marked) {
      const facts = factsAt(move.ply, move.san, move.tag, move.cpBefore)
      if (!facts.square) continue

      rows.push({
        ...facts,
        game,
        ply: move.ply,
        moveNumber: move.moveNumber,
        san: move.san,
        tag: move.tag,
        cpBefore: move.cpBefore,
        cpAfter: move.cpAfter,
        square: facts.square,
        piece: pieceMoved(move.san),
        stood: standingOf(move.cpBefore, config),
      })
    }
  }

  /*
   * One ordering rule, most recent first, and it holds inside a game as well as between
   * them. Newest game first with the moves ascending underneath read as two sorts facing
   * opposite ways: move 31 was played after move 12, so under "most recent first" it
   * comes first.
   */
  return rows.sort((a, b) => b.game.playedAt - a.game.playedAt || b.ply - a.ply)
}

/** The reading for one ply, with a rejected one counting as no reading. */
function readingAt(
  verdicts: Record<string, MoveVerdict>,
  ply: number,
): MoveVerdict | null {
  const found = verdicts[String(ply)]
  return found && !found.dismissed ? found : null
}

/**
 * The bands a move can be played from, best first.
 *
 * The order the verdict grid already reads in, and `mate` is left out because a position
 * past the mate score is one you are being mated in — there is no move to mark there that
 * the grading would not refuse. A band with nothing marked keeps its chip, since "I am
 * never marked from a lost position" is the sort of thing the row exists to show.
 */
export const STOOD_IN: Standing[] = [...STANDINGS]
  .filter(standing => standing !== 'mate')
  .reverse()

/** Which marks the account actually shows, worst first, for the filter row. */
export function activeMarks(config = settings()): string[] {
  return SEVERITIES.filter(severity => config.marks.includes(severity))
    .map(severity => SEVERITY_MARK[severity])
    .reverse()
}

/**
  * What the position asked for, by the app's own word for it.
  *
  * `breadthOf` is the rule the verdict is already named from — `sharp` is a line to find,
  * `tight` a few playable moves, `stable` a position that forgave anything — so the filter
  * uses it rather than the raw count of holds. Counts were tried and are worse: they look
  * precise and are not, because what counts as few is a setting (`narrow`), and `5 of 5`
  * and `3 of 3` are the same thing said twice.
  */
export const BREADTHS_IN: Breadth[] = BREADTHS

/** What a move's reading says the position asked for. Null until the second pass reads it. */
export function breadthOfRow(row: MoveFacts): Breadth | null {
  return row.breadth
}

export interface MistakeFilter {
  /** Marks to keep. Empty means every mark the account shows. */
  marks: string[]
  /** Pieces to keep. Empty means every piece. */
  pieces: Piece[]
  /**
   * What has to be on the board, and what must not: `r` is a rook somewhere, `-q` is no
   * queen for either side. All of them have to be true, so `r`, `-q`, `-b`, `-n` is a rook
   * endgame. Empty means whatever is on it.
   */
  board: string[]
  /** Endings to keep, as `Ending` names them, pawn for pawn or by the pawn difference. */
  endings: string[]
  /** Whether you had the stronger side of that ending. Only read while one is picked. */
  stronger: Tri
  /** Phase labels to keep, as `gamePhases` writes them. Empty means anywhere. */
  phases: string[]
  /** Think-time band labels to keep. Empty means however long you took. */
  think: string[]
  /** Squares the move landed on, as played. Empty means anywhere on the board. */
  squares: string[]
  /** Bands you were standing in. Empty means wherever you stood. */
  stood: Standing[]
  /** What the position asked for. Empty means whatever it asked. */
  breadth: Breadth[]
  /** What became of the game. Empty means however it went. */
  arcs: Arc[]
  reviewed: Tri
  starred: Tri
  hard: Tri
  /**
   * Tags to keep: a move carrying **any** of them passes, and `NO_TAG` keeps the moves
   * carrying none — so "untagged or tagged fork" is one press each. Empty means any.
   */
  tags: string[]
}

/** The value of the Tags row that stands for a move with no tag at all. */
export const NO_TAG = '-'

/** Whether something carries any of the tags picked. None picked asks nothing. */
export function carriesTag(tags: string[], picked: string[]): boolean {
  return picked.length === 0 || (tags.length === 0 ? [NO_TAG] : tags).some(tag => picked.includes(tag))
}

/** Whether something carries every one of the tags picked, so that each one more narrows. */
// shortcut: two tags of one name are one chip and both would be asked for, match by name if a list ever has twins
export function carriesEveryTag(tags: string[], picked: string[]): boolean {
  return picked.every(tag => (tag === NO_TAG ? tags.length === 0 : tags.includes(tag)))
}

/** A yes-or-no row that can also not be asked. */
export type Tri = 'any' | 'yes' | 'no'
export const TRIS: Tri[] = ['any', 'yes', 'no']

export const NO_MISTAKE_FILTER: MistakeFilter = {
  marks: [],
  pieces: [],
  board: [],
  endings: [],
  stronger: 'any',
  phases: [],
  think: [],
  squares: [],
  stood: [],
  breadth: [],
  arcs: [],
  reviewed: 'any',
  starred: 'any',
  hard: 'any',
  tags: [],
}

function triHolds(tri: Tri, value: boolean): boolean {
  return tri === 'any' || (tri === 'yes') === value
}

/**
 * The same filter with the square picked off.
 *
 * The heatmap is the control that sets `squares`, so it has to draw the board with that
 * one not applied — otherwise choosing e5 leaves a board with one square on it and no way
 * to choose another. It is the chips' rule, one filter narrower: a control shows you what
 * it would give you, not what it has already given you.
 */
export function exceptSquares(filter: MistakeFilter): MistakeFilter {
  return except(filter, 'squares')
}

export function matchesMistake(row: MoveFacts, filter: MistakeFilter): boolean {
  if (filter.marks.length > 0 && (row.tag === null || !filter.marks.includes(row.tag))) {
    return false
  }
  if (filter.pieces.length > 0 && (row.piece === null || !filter.pieces.includes(row.piece))) {
    return false
  }
  if (!filter.board.every(want => (want[0] === '-' ? !row.board.includes(want[1]) : row.board.includes(want)))) {
    return false
  }
  if (filter.endings.length > 0) {
    const ending = endingOfBoard(row.board)
    if (!filter.endings.includes(ending.exact) && !filter.endings.includes(ending.shape)) return false
    // an ending where both have the same has no stronger side, so asking for one drops it
    if (filter.stronger !== 'any' && ending.stronger !== (filter.stronger === 'yes')) return false
  }
  if (filter.phases.length > 0 && (row.phase === null || !filter.phases.includes(row.phase))) {
    return false
  }
  /*
   * A move with no reading is dropped by a think filter rather than kept. The question
   * being asked is how long you took, and a game the clock was never captured for has no
   * answer — folding those in with the fast moves would be inventing one. How many that
   * is, is on the screen beside the chips.
   */
  if (filter.think.length > 0 && (row.thinkBand === null || !filter.think.includes(row.thinkBand))) {
    return false
  }
  if (filter.squares.length > 0 && (row.square === null || !filter.squares.includes(row.square))) {
    return false
  }
  if (filter.stood.length > 0 && (row.stood === null || !filter.stood.includes(row.stood))) {
    return false
  }
  if (filter.arcs.length > 0 && (row.arc === null || !filter.arcs.includes(row.arc))) return false
  if (!triHolds(filter.reviewed, row.reviewed)) return false
  if (!triHolds(filter.starred, row.starred)) return false
  if (!triHolds(filter.hard, row.hard)) return false
  if (!carriesTag(row.tags, filter.tags)) return false
  /*
   * A move the second pass has not read has no reading to ask, so this drops it rather
   * than guessing — the rule a think filter follows for a game with no clocks. How many
   * that is sits in the row's own label.
   */
  if (filter.breadth.length > 0) {
    const breadth = row.breadth
    if (breadth === null || !filter.breadth.includes(breadth)) return false
  }
  return true
}

/**
 * The same filter with one row switched off.
 *
 * Every chip is meant to say what pressing it would give you, which means counting with
 * the *other* rows in force and not its own — the patterns finder's rule. `exceptSquares`
 * was that for one row; this is it for any of them, so a count can never be measured
 * against a slice the page is no longer showing.
 */
export function except(filter: MistakeFilter, row: keyof MistakeFilter): MistakeFilter {
  return { ...filter, [row]: NO_MISTAKE_FILTER[row] }
}

/** How many rows are narrowing, for the panel's one Reset. */
export function activeMoveRows(filter: MistakeFilter): number {
  return (Object.keys(NO_MISTAKE_FILTER) as (keyof MistakeFilter)[]).filter(
    row => JSON.stringify(filter[row]) !== JSON.stringify(NO_MISTAKE_FILTER[row]),
  ).length
}

/** Adds or removes one value from a list row, which is what pressing a chip means. */
export function toggleIn<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter(entry => entry !== value) : [...list, value]
}

/*
 * The filter as a query string. The list rows are comma lists and the yes-or-no rows a
 * word; `played` because `phase` is the dashboard's Ended in, and `reviewed` because
 * `review` is the dashboard's own review row.
 */
const LIST_KEYS = {
  marks: 'mark',
  pieces: 'piece',
  board: 'board',
  endings: 'endgame',
  phases: 'played',
  think: 'think',
  squares: 'square',
  stood: 'stood',
  breadth: 'breadth',
  arcs: 'arc',
  // `tag` is the dashboard's own review-tag filter
  tags: 'tags',
} as const
const TRI_KEYS = ['reviewed', 'starred', 'hard', 'stronger'] as const

export function writeMoveFilter(filter: MistakeFilter): Record<string, string> {
  const query: Record<string, string> = {}
  for (const [row, key] of Object.entries(LIST_KEYS) as [keyof typeof LIST_KEYS, string][]) {
    if (filter[row].length > 0) query[key] = filter[row].join(',')
  }
  for (const row of TRI_KEYS) if (filter[row] !== 'any') query[row] = filter[row]
  return query
}

/** The mirror, dropping any value the vocabulary does not hold — see `readSource`. */
export function readMoveFilter(params: URLSearchParams): MistakeFilter {
  const list = (key: string) => (params.get(key) ?? '').split(',').filter(Boolean)
  const known = <T extends string>(key: string, values: readonly T[]) =>
    list(key).filter((value): value is T => (values as readonly string[]).includes(value))
  const tri = (key: string): Tri => {
    const value = params.get(key)
    return value === 'yes' || value === 'no' ? value : 'any'
  }

  const endings = list('endgame').filter(isEndingKey)

  return {
    // a mark is whatever the account shows, which is a setting rather than a fixed list
    marks: list('mark').filter(value => value === '??' || value === '?' || value === '?!'),
    pieces: known('piece', PIECES),
    board: known('board', BOARD_PIECES.flatMap(piece => [piece, `-${piece}`])),
    endings,
    stronger: endings.length > 0 ? tri('stronger') : 'any',
    // by shape, not against the phases in force: this is read at mount, before the
    // account's own phases have loaded, and checking then dropped every custom label
    phases: list('played').filter(value => /^\d+(-\d+|\+)$/.test(value)),
    think: known('think', THINK_LABELS),
    squares: list('square').filter(value => /^[a-h][1-8]$/.test(value)),
    stood: known('stood', STOOD_IN),
    breadth: known('breadth', BREADTHS),
    arcs: known('arc', ARCS),
    reviewed: tri('reviewed'),
    starred: tri('starred'),
    hard: tri('hard'),
    // a tag id is whatever the vocabulary minted, so anything non-empty is kept
    tags: list('tags'),
  }
}

export interface HeatSquare {
  square: string
  count: number
  /** 0 to 1 against the worst square, which is what the shading is drawn from. */
  share: number
}

/**
 * How often a mistake landed on each square, as played.
 *
 * **The square is the square.** This mirrored a Black game's ranks onto White's for a
 * while, so that your own side was always at the bottom and a weakness in front of your
 * own king read on one rank instead of two. The argument was about *relative* geometry
 * and the board it was drawn on was labelled with *absolute* names, which is a
 * contradiction and it told a lie: the square printed `e5` held White's e5 mistakes and
 * Black's e4 ones, and e4 and e5 are not the same square to anybody. A relative board
 * would need relative labels — "my second rank" — and that is a second coordinate system
 * for the sake of a question the Colour chips already answer honestly, by narrowing to
 * one colour and letting rank 7 be rank 7.
 *
 * `share` is measured against the worst square rather than the total, because the
 * question is which squares stand out and a true share would make every one of
 * sixty-four a sliver. The same reasoning the think-time bars follow.
 */
export function heatmapOf(rows: MistakeRow[]): HeatSquare[] {
  const counts = new Map<string, number>()

  for (const row of rows) {
    counts.set(row.square, (counts.get(row.square) ?? 0) + 1)
  }

  const worst = Math.max(0, ...counts.values())
  return [...counts.entries()].map(([square, count]) => ({
    square,
    count,
    share: worst === 0 ? 0 : count / worst,
  }))
}

/** The count on each square, keyed for a board to look up as it draws. */
export function heatBySquare(rows: MistakeRow[]): Map<string, HeatSquare> {
  return new Map(heatmapOf(rows).map(entry => [entry.square, entry]))
}

/** How many of each mark are in a set of rows, for the chips to carry their counts. */
export function countBy<R, T extends string>(rows: R[], of: (row: R) => T): Map<T, number> {
  const counts = new Map<T, number>()
  for (const row of rows) {
    const key = of(row)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

export interface PhaseFaults {
  /** Your analysed moves played in the phase. */
  moves: number
  marked: number
}

/**
 * How many of the moves you played in each phase were marked, by the phase's label. Only
 * games at the current depth, since it is a rate and a shallower search marks fewer.
 */
export function faultsByPhase(games: GameRecord[], config = settings()): Map<string, PhaseFaults> {
  const phases = gamePhases(config)
  const found = new Map<string, PhaseFaults>(phases.map(phase => [phase.label, { moves: 0, marked: 0 }]))
  for (const game of games) {
    if (!isComparable(game)) continue
    for (const move of game.analysis?.moves ?? []) {
      const phase = found.get(phaseOfMove(move.moveNumber, phases) ?? '')
      if (!phase) continue
      phase.moves++
      if (isFault(move.tag, config.marks)) phase.marked++
    }
  }
  return found
}
