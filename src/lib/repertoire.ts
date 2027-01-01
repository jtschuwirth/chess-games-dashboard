/**
 * The repertoire: the exact moves you have prepared, one book per colour.
 *
 * A book is its positions, and a move is a link from one to the next, so two move orders
 * that meet are one position and nothing is prepared twice. What each game did against it
 * is worked out on read and stored nowhere: a line added today re-reads every old game.
 */
import { fastPositionKeys } from './fast-replay'
import { START_FEN, fromPgn, size, treeFromMoves, walk, type MoveNode, type MoveTree } from './movetree'
import { MAX_OPENING_PLY, chessPositionKeys, formatMoves, positionKey, type GameKeys } from './opening'
import { reviewedPlies } from './review'
import type { Shape } from './shapes'
import { pgnHeaders, splitPgnGames } from './upload'
import type { Color, GameRecord, OpeningLine } from '@/types/chess'

/** What a position can point at, as a list of ids. */
export type BookLink = 'patternIds' | 'playerIds'

export interface BookPosition {
  /** What is prepared from here and the position each move leads to. The first is the main one. */
  moves: Record<string, string>
  comment?: string
  shapes?: Shape[]
  patternIds?: string[]
  playerIds?: string[]
}

/** Every position prepared, by `positionKey`. The last position of a line is in it too, with no moves. */
export type Book = Record<string, BookPosition>
export type Repertoire = Record<Color, Book>

export const START_KEY = positionKey(START_FEN)

/** The position before each move of a line, and the one after the last. */
export const keysAlong = (sans: string[]): string[] => [
  START_KEY,
  ...(fastPositionKeys(sans, sans.length) ?? chessPositionKeys(sans, sans.length)),
]

/* ------------------------------------------------------------------ editing */

const withMove = (book: Book, from: string, san: string, to: string): Book => ({
  ...book,
  [to]: book[to] ?? { moves: {} },
  [from]: { ...book[from], moves: { ...book[from]?.moves, [san]: to } },
})

/** A line from the first move, following what is already there. */
export function addLine(book: Book, sans: string[]): Book {
  const keys = keysAlong(sans)
  return sans.reduce(
    (out, san, ply) => (out[keys[ply]]?.moves[san] ? out : withMove(out, keys[ply], san, keys[ply + 1])),
    book,
  )
}

/** Everything in a tree, comments and drawings included. What is already written stays, and comes first. */
export function addTree(book: Book, tree: MoveTree): Book {
  // copied once and written to, because a paste can be thousands of moves
  const out: Book = { ...book }
  const at = (key: string) => (out[key] = { ...out[key], moves: { ...out[key]?.moves } })
  const add = (from: string, nodes: MoveNode[]) => {
    for (const node of nodes) {
      const to = positionKey(node.fen)
      at(from).moves[node.san] = to
      const position = at(to)
      const said = node.comment?.trim()
      if (said && !position.comment?.includes(said)) {
        position.comment = position.comment ? `${position.comment}\n${said}` : said
      }
      if (node.shapes) position.shapes = [...new Set([...(position.shapes ?? []), ...node.shapes])]
      add(to, node.children)
    }
  }
  const start = at(positionKey(tree.startFen))
  if (tree.shapes) start.shapes = [...new Set([...(start.shapes ?? []), ...tree.shapes])]
  add(positionKey(tree.startFen), tree.children)
  return out
}

/**
 * Takes a move out, and every position that only it led to. One you also reach by another
 * move order stays, with what is after it.
 */
export function removeMove(book: Book, from: string, san: string): Book {
  const moves = { ...book[from]?.moves }
  delete moves[san]
  const cut: Book = { ...book, [from]: { ...book[from], moves } }

  const out = bookFrom(cut, START_KEY)
  // a start with nothing after it is an empty repertoire
  return Object.keys(out).length > 1 ? out : {}
}

/** The part of a book that can be reached from a position, the position included. */
export function bookFrom(book: Book, from: string): Book {
  const out: Book = {}
  const queue = [from]
  while (queue.length > 0) {
    const key = queue.pop()!
    if (out[key] || !book[key]) continue
    out[key] = book[key]
    queue.push(...Object.values(book[key].moves))
  }
  return out
}

/** How many moves a book holds. */
export const countMoves = (book: Book): number =>
  Object.values(book).reduce((sum, position) => sum + Object.keys(position.moves).length, 0)

/** What is being written and drawn on a position. Whatever is absent is left as it is saved. */
export type BookNote = Pick<BookPosition, 'comment' | 'shapes'>

/** An empty comment is no comment, no shapes is no drawing, and a position not in the book is left out. */
export function setNote(book: Book, key: string, { comment, shapes }: BookNote): Book {
  if (!book[key]) return book
  const position = { ...book[key] }
  if (comment?.trim()) position.comment = comment
  else if (comment !== undefined) delete position.comment
  if (shapes?.length) position.shapes = shapes
  else if (shapes) delete position.shapes
  return { ...book, [key]: position }
}

/** Which parts of a note are not what is saved. The order things were drawn in does not count. */
export function unsavedIn(position: BookPosition | undefined, { comment, shapes }: BookNote): (keyof BookNote)[] {
  const drawn = (list: Shape[] = []) => [...list].sort().join()
  return [
    ...(comment !== undefined && comment.trim() !== (position?.comment ?? '').trim() ? ['comment' as const] : []),
    ...(shapes && drawn(shapes) !== drawn(position?.shapes) ? ['shapes' as const] : []),
  ]
}

export function toggleLink(book: Book, key: string, field: BookLink, id: string): Book {
  if (!book[key]) return book
  const ids = book[key][field] ?? []
  const next = ids.includes(id) ? ids.filter(one => one !== id) : [...ids, id]
  const position = { ...book[key], [field]: next }
  if (next.length === 0) delete position[field]
  return { ...book, [key]: position }
}

export interface PgnRead {
  trees: MoveTree[]
  /** Moves that could not be played, where each line was left. */
  bad: string[]
  /** Chapters that start from a set-up position, which no line from move one leads to. */
  setUp: number
}

/** A paste of one line, one game or a whole study, a tree for each. */
export function readPgn(text: string): PgnRead {
  const out: PgnRead = { trees: [], bad: [], setUp: 0 }
  for (const game of splitPgnGames(text)) {
    const { FEN } = pgnHeaders(game)
    if (FEN && positionKey(FEN) !== START_KEY) {
      out.setUp++
      continue
    }
    for (const line of splitLines(game.replace(/^(\s*\[[^\]]*\])+/, ''))) {
      const tree = fromPgn(line, START_FEN, san => out.bad.push(san))
      if (size(tree) > 0) out.trees.push(tree)
    }
  }
  return out
}

/** Lines typed one under the other, each starting at move 1. One inside a comment or a bracket is not a new line. */
function splitLines(text: string): string[] {
  const count = (part: string, mark: string) => part.split(mark).length
  return text.split(/\n(?=\s*1\.\s*[^.\s])/).reduce<string[]>((lines, part) => {
    const last = lines.at(-1)
    const open =
      last !== undefined && (count(last, '{') > count(last, '}') || count(last, '(') > count(last, ')'))
    if (open) lines[lines.length - 1] = `${last}\n${part}`
    else lines.push(part)
    return lines
  }, [])
}

/* ------------------------------------------------------------------ reading */

/** The main moves on from a position, to the end of the line or back to where it has been. */
export function mainFrom(book: Book, key: string): string[] {
  const seen = new Set<string>()
  const sans: string[] = []
  for (let at = key; book[at] && !seen.has(at); ) {
    seen.add(at)
    const next = Object.entries(book[at].moves)[0]
    if (!next) break
    sans.push(next[0])
    at = next[1]
  }
  return sans
}

/** One line as a tree for the board, carrying what the book says at each position. */
export function lineTree(book: Book, sans: string[]): MoveTree {
  const tree = treeFromMoves(sans)
  if (book[START_KEY]?.shapes) tree.shapes = book[START_KEY].shapes
  for (const { node } of walk(tree)) {
    const position = book[positionKey(node.fen)]
    if (position?.comment) node.comment = position.comment
    if (position?.shapes) node.shapes = position.shapes
  }
  return tree
}

/** The shortest way to a position, or null when it is not in the book. */
export function lineTo(book: Book, key: string): string[] | null {
  const seen = new Set([START_KEY])
  let level: { key: string; line: string[] }[] = [{ key: START_KEY, line: [] }]
  while (level.length > 0) {
    const found = level.find(entry => entry.key === key)
    if (found) return book[key] ? found.line : null
    level = level.flatMap(entry =>
      Object.entries(book[entry.key]?.moves ?? {}).flatMap(([san, to]) => {
        if (seen.has(to)) return []
        seen.add(to)
        return [{ key: to, line: [...entry.line, san] }]
      }),
    )
  }
  return null
}

/** The same position by moves that are saved: the ones given where they all are, else the shortest way. */
export function savedLine(book: Book, sans: string[]): string[] {
  const keys = keysAlong(sans)
  return sans.every((san, ply) => book[keys[ply]]?.moves[san]) ? sans : (lineTo(book, keys[sans.length]) ?? sans)
}

/** The lines to every position that passes, the start left out. */
export function linesTo(book: Book, match: (key: string, position: BookPosition) => boolean): string[][] {
  return Object.entries(book)
    .filter(([key, position]) => key !== START_KEY && match(key, position))
    .map(([key]) => lineTo(book, key))
    .filter(line => line !== null)
}

/** Whether a saved opening is one of this colour's. */
export const isFor = (opening: Pick<OpeningLine, 'color'>, color: Color): boolean =>
  opening.color === 'any' || opening.color === color

/** The saved openings a line has been through, by the positions in it, in the order it reached them. */
export function openingsMet(openings: OpeningLine[], color: Color, keys: string[]): OpeningLine[] {
  return openings
    .filter(opening => isFor(opening, color))
    .map(opening => ({ opening, at: keys.findIndex(key => opening.keys.includes(key)) }))
    .filter(({ at }) => at > 0)
    .sort((a, b) => a.at - b.at)
    .map(({ opening }) => opening)
}

/** Moves with nothing to choose between them, and the runs that branch off the end. */
export interface Run {
  /** Every move from the first one to the end of this run. */
  line: string[]
  /** Where this run starts in `line`. */
  from: number
  /** The position after each of its own moves. */
  keys: string[]
  under: Run[]
  /** How many moves it holds, the runs under it included. */
  size: number
  /** It ends in a position whose moves are listed further up, reached by another move order. */
  transposes: boolean
}

/** The book as a tree to read, each position opened out once. */
export function runsOf(book: Book, key = START_KEY, line: string[] = [], seen = new Set([START_KEY])): Run[] {
  return Object.entries(book[key]?.moves ?? {}).map(([san, to]) => {
    const run: Run = { line: [...line, san], from: line.length, keys: [to], under: [], size: 1, transposes: false }
    for (let at = to; ; at = run.keys[run.keys.length - 1]) {
      const next = Object.entries(book[at]?.moves ?? {})
      if (seen.has(at)) {
        run.transposes = next.length > 0
        return run
      }
      seen.add(at)
      if (next.length === 1) {
        run.line.push(next[0][0])
        run.keys.push(next[0][1])
        run.size++
        continue
      }
      run.under = runsOf(book, at, run.line, seen)
      run.size += run.under.reduce((sum, below) => sum + below.size, 0)
      return run
    }
  })
}

/** Where a line stands in the runs. Past a transposition that is under the order its position is opened out in. */
export function listedAt(runs: Run[], line: string[]): string[] {
  const key = keysAlong(line)[line.length]
  let listed: string[] | null = null
  const visit = (run: Run): boolean => {
    const own = run.keys.indexOf(key)
    if (own !== -1) {
      const way = run.line.slice(0, run.from + own + 1)
      if (way.join() === line.join()) {
        listed = way
        return true
      }
      if (!run.transposes || own < run.keys.length - 1) listed ??= way
    }
    return run.under.some(visit)
  }
  runs.some(visit)
  return listed ?? line
}

/* ------------------------------------------------------- games against the book */

/** You played something else, they played something with no answer, the line ran out, or the game did. */
export type BookExit = 'you' | 'them' | 'ended' | 'whole'

export interface BookReading {
  /** How many of your own moves were in the book. */
  moves: number
  exit: BookExit
  /** The half-moves played when it was left, which is the index of the move that left it. */
  ply: number
  /** The last position the game shared with the book. */
  key: string
  /** What was prepared there. */
  prepared: string[]
}

/**
 * How one game went against the book for your colour, or null when it never entered it.
 *
 * It is left at the **last** position the two share and not at the first move that differs,
 * so getting to your line by another move order is not leaving it. A game whose first
 * prepared position is the start never entered: another first move is a part of the game
 * with no repertoire, and counts for nothing.
 */
export function readGame(book: Book, game: Pick<GameRecord, 'moves' | 'color'>, keys: GameKeys): BookReading | null {
  let ply = 0
  let key = START_KEY
  for (const [at, reached] of keys) {
    // a game can shuffle back to the start, which is not entering it
    if (reached > ply && at !== START_KEY && book[at]) {
      ply = reached
      key = at
    }
  }
  if (ply === 0) return null

  const prepared = Object.keys(book[key].moves)
  const yours = (ply % 2 === 0) === (game.color === 'white')
  const exit: BookExit =
    game.moves.length <= ply
      ? 'whole'
      : // shortcut: games are replayed this far, so a line prepared past move 30 reads as having ended there
        prepared.length === 0 || ply >= MAX_OPENING_PLY
        ? 'ended'
        : yours
          ? 'you'
          : 'them'
  return { moves: game.color === 'white' ? Math.ceil(ply / 2) : Math.floor(ply / 2), exit, ply, key, prepared }
}

/** A reading in a few words, for a row in a list: `6 book moves, you left at 7.Nf3`. */
export function readingLine({ moves, exit, ply }: BookReading, game: Pick<GameRecord, 'moves'>): string {
  const count = `${moves} book move${moves === 1 ? '' : 's'}`
  if (exit === 'whole') return `${count}, to the end of the game`
  if (exit === 'ended') return `${count}, then your line ended`
  return `${count}, ${exit === 'you' ? 'you' : 'they'} left at ${formatMoves([game.moves[ply]], ply)}`
}

export interface BookTally {
  /** The games that entered the repertoire, which is what everything else is out of. */
  games: number
  /** Your own book moves a game, to one decimal. Null with no games. */
  average: number | null
  exits: Record<BookExit, number>
}

export function tallyBook(readings: Iterable<BookReading | undefined>): BookTally {
  const exits = { you: 0, them: 0, ended: 0, whole: 0 }
  let games = 0
  let moves = 0
  for (const reading of readings) {
    if (!reading) continue
    games++
    moves += reading.moves
    exits[reading.exit]++
  }
  return { games, average: games === 0 ? null : Math.round((10 * moves) / games) / 10, exits }
}

/** A tally in a few words, for a move beside others: `6.2 book moves, you left 30%`. */
export const tallyLine = (tally: BookTally): string =>
  tally.average === null ? '' : `${tally.average} book moves, you left ${exitShare(tally, 'you')}%`

/** A share of the games that entered, as a whole percentage. */
export const exitShare = (tally: BookTally, exit: BookExit): number =>
  tally.games === 0 ? 0 : Math.round((100 * tally.exits[exit]) / tally.games)

export interface ExitGroup {
  /** The saved moves to where it was left, with the one that left it, where somebody did. */
  line: string[]
  prepared: string[]
  games: GameRecord[]
}

/** The places the book is left in one way, the most often first. */
export function exitsBy(
  book: Book,
  games: GameRecord[],
  readings: Map<string, BookReading>,
  exit: BookExit,
): ExitGroup[] {
  const groups = new Map<string, ExitGroup>()
  for (const game of games) {
    const reading = readings.get(game.id)
    if (reading?.exit !== exit) continue
    const { ply, key, prepared } = reading
    const left = exit === 'you' || exit === 'them'
    const id = left ? `${key} ${game.moves[ply]}` : key
    const group = groups.get(id) ?? {
      line: [...savedLine(book, game.moves.slice(0, ply)), ...(left ? [game.moves[ply]] : [])],
      prepared,
      games: [],
    }
    group.games.push(game)
    groups.set(id, group)
  }
  return [...groups.values()].sort((a, b) => b.games.length - a.games.length)
}

/**
 * Every place either colour's book was left by a move and nothing was done about it, the
 * latest first. A move of theirs goes once it is answered in the book; one of yours once its
 * latest game says something about that move, so playing it again brings it back.
 */
export function recentExits(
  repertoire: Repertoire,
  games: GameRecord[],
  readings: Map<string, BookReading>,
): (ExitGroup & { color: Color; exit: 'you' | 'them'; /** The move that left it, in the latest game. */ ply: number })[] {
  const latest = [...games].sort((a, b) => b.playedAt - a.playedAt)
  return (['white', 'black'] as const)
    .flatMap(color => {
      const mine = latest.filter(game => game.color === color)
      return (['you', 'them'] as const).flatMap(exit =>
        exitsBy(repertoire[color], mine, readings, exit).map(group => ({
          ...group,
          color,
          exit,
          ply: readings.get(group.games[0].id)!.ply,
        })),
      )
    })
    .filter(({ exit, ply, games: [last] }) => exit === 'them' || !reviewedPlies(last.review).has(ply))
    .sort((a, b) => b.games[0].playedAt - a.games[0].playedAt)
}

/* ---------------------------------------------------------- the address and the document */

/** The repertoire with a line on its board, and the filters its games are read under. */
export function repertoireHref(color: Color, line: string[], search = ''): string {
  const params = new URLSearchParams(search)
  params.set('color', color)
  if (line.length > 0) params.set('line', line.join(','))
  return `/openings/repertoire?${params}`
}

/** Kept as one string: Firestore indexes every key of a map, and a position is a key. */
export function packBook(book: Book): string {
  const packed = JSON.stringify(book)
  // shortcut: one document a colour holds about 6,000 moves; split it by first move if that is ever reached
  if (new TextEncoder().encode(packed).length > 950_000) {
    throw new Error('This repertoire is full. Remove some lines before adding more.')
  }
  return packed
}

/** A document that does not read throws, since taking it for an empty one would write over it. */
export const unpackBook = (packed: unknown): Book => (typeof packed === 'string' ? JSON.parse(packed) : {})
