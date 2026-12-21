import { Chess } from 'chess.js'
import { fastPositionKeys } from './fast-replay'
import { normalizeStudy } from './study'
import { readTags } from './study-tags'
import {
  COLOR_LABEL,
  type AltLine,
  type GameRecord,
  type NewOpeningLine,
  type OpeningColor,
  type OpeningLine,
} from '@/types/chess'

/**
 * How deep into a game we look for the opening position. Openings transpose long
 * before move 30, and this bounds the replay cost when a few hundred games load.
 */
export const MAX_OPENING_PLY = 60

/**
 * Piece placement + side to move + castling rights: the first three FEN fields.
 * Dropping the move counters is what lets a transposition match; dropping the
 * en-passant square avoids a spurious mismatch between the same position reached
 * with and without a double pawn push.
 */
export function positionKey(fen: string): string {
  const [placement, turn, castling] = fen.split(' ')
  return `${placement} ${turn} ${castling}`
}

export interface ParsedOpening {
  moves: string[]
  positionKey: string
  ply: number
}

/** Turns a pasted line like "1. e4 c6 2. d4 d5" into moves + the position it reaches. */
export function parseOpening(pgn: string): ParsedOpening {
  const chess = new Chess()

  try {
    chess.loadPgn(pgn.trim())
  } catch {
    throw new Error('Invalid PGN — check the move notation and try again.')
  }

  const moves = chess.history()
  if (moves.length === 0) {
    throw new Error('That line has no moves — an empty opening would match every game.')
  }

  return { moves, positionKey: positionKey(chess.fen()), ply: moves.length }
}

/**
 * Every position the game passed through, and the half-move it first stood there.
 *
 * It was a `Set` and could only answer whether a position was reached, never when — so
 * two saved openings both matching a game said nothing about which came first, which is
 * the whole of "this was a Queen's Gambit that became a Panov". A `Map` answers `.has`
 * exactly as a `Set` does, so this cost nothing at the call sites that only ask that.
 *
 * The first ply wins on a repetition: you reached the position when you first stood in
 * it, not when you wandered back through it on move 30.
 */
export type GameKeys = Map<string, number>

export function gamePositionKeys(moves: string[], limitPly: number = MAX_OPENING_PLY): GameKeys {
  const keys: GameKeys = new Map()
  for (const [i, key] of (fastPositionKeys(moves, limitPly) ?? chessPositionKeys(moves, limitPly)).entries()) {
    if (!keys.has(key)) keys.set(key, i + 1)
  }
  return keys
}

const onBoard = new WeakMap<string[], string[]>()

const menOf = (placement: string, letters: string) =>
  [...letters].map(piece => piece.repeat(placement.split(piece).length - 1)).join('').toLowerCase()

/**
 * What each side still has before each move, White first: `rpp-rp` is a rook and two
 * pawns against a rook and one. Kings are left out, since they never go. Kept per move
 * list, because every filter press asks again.
 */
export function piecesBefore(moves: string[]): string[] {
  let out = onBoard.get(moves)
  if (!out) {
    const keys = fastPositionKeys(moves, moves.length) ?? chessPositionKeys(moves, moves.length)
    let men = 'qrrbbnnpppppppp-qrrbbnnpppppppp'
    out = [men]
    for (const [ply, key] of keys.entries()) {
      // only a capture or a promotion changes it
      if (/[x=]/.test(moves[ply])) {
        const placement = key.slice(0, key.indexOf(' '))
        men = `${menOf(placement, 'QRBNP')}-${menOf(placement, 'qrbnp')}`
      }
      out.push(men)
    }
    onBoard.set(moves, out)
  }
  return out
}

/** The same list from chess.js: slower, and the answer for a move the fast one cannot read. */
export function chessPositionKeys(moves: string[], limitPly: number): string[] {
  const chess = new Chess()
  const keys: string[] = []
  for (const san of moves.slice(0, limitPly)) {
    try {
      chess.move(san)
    } catch {
      break // corrupt move list — keep whatever we replayed successfully
    }
    keys.push(positionKey(chess.fen()))
  }
  return keys
}

/** The main line and every alternate, as the lines they are. */
export function openingLines(opening: OpeningLine): AltLine[] {
  const main: AltLine = {
    pgn: opening.pgn,
    moves: opening.moves,
    positionKey: opening.positionKey,
    ply: opening.ply,
  }
  return [main, ...(opening.alts ?? [])]
}

export function gameMatchesOpening(
  game: GameRecord,
  keys: GameKeys,
  opening: OpeningLine,
): boolean {
  if (opening.color !== 'any' && game.color !== opening.color) return false
  return opening.keys.some(key => keys.has(key))
}

/**
 * The half-move at which the game first stood in any of this opening's positions, or
 * null when it never did. Colour is not checked here — `gameMatchesOpening` owns that.
 */
export function reachedAt(keys: GameKeys, opening: OpeningLine): number | null {
  let first: number | null = null
  for (const key of opening.keys) {
    const ply = keys.get(key)
    if (ply !== undefined && (first === null || ply < first)) first = ply
  }
  return first
}

/** ["e4","c6","d4"] -> "1. e4 c6 2. d4"; `from` is the half-moves already played. */
export function formatMoves(moves: string[], from = 0): string {
  return moves
    .map((san, i) => {
      const ply = from + i
      const number = Math.floor(ply / 2) + 1
      if (ply % 2 === 0) return `${number}. ${san}`
      return i === 0 ? `${number}… ${san}` : san
    })
    .join(' ')
}

/* ------------------------------------------------------- variation tree */

export interface OpeningNode {
  opening: OpeningLine
  children: OpeningNode[]
  depth: number
}

/** True when `parent` is a strict move-prefix of `child` — 1.e4 c6 is a parent of 1.e4 c6 2.d4 d5. */
export function isParentLine(parent: string[], child: string[]): boolean {
  if (parent.length >= child.length) return false
  return parent.every((san, index) => san === child[index])
}

const COLOR_SUFFIX: Record<OpeningColor, string> = {
  any: '',
  white: ` (${COLOR_LABEL.white})`,
  black: ` (${COLOR_LABEL.black})`,
}

/** "Caro-Kann (Black)" — what tells two same-line repertoires apart on screen. */
export function openingLabel(opening: OpeningLine): string {
  return opening.name + COLOR_SUFFIX[opening.color]
}

/**
 * Whether `parent` may adopt `child`. A line only joins a repertoire of the same
 * colour: the Panov Attack saved as White must not land under a Caro-Kann saved as
 * Black. A colour-agnostic parent takes anything, since its own totals already cover
 * both sides; the reverse would widen the parent past the colour it was saved with.
 */
export function canNest(
  parent: { color: OpeningColor },
  child: { color: OpeningColor },
): boolean {
  return parent.color === 'any' || parent.color === child.color
}

/**
 * Nests saved lines by move prefix: a line whose moves continue another saved line of
 * the same colour becomes its sub-variation, under the deepest such line. Transpositions
 * into a different opening are not considered here — only the literal move order.
 */
export function buildOpeningTree(openings: OpeningLine[]): OpeningNode[] {
  const shortestFirst = [...openings].sort(
    (a, b) => a.ply - b.ply || a.name.localeCompare(b.name),
  )
  const placed: OpeningNode[] = []
  const roots: OpeningNode[] = []

  for (const opening of shortestFirst) {
    const node: OpeningNode = { opening, children: [], depth: 0 }

    let parent: OpeningNode | null = null
    for (const candidate of placed) {
      if (!isParentLine(candidate.opening.moves, opening.moves)) continue
      if (!canNest(candidate.opening, opening)) continue

      if (!parent || candidate.opening.ply > parent.opening.ply) {
        parent = candidate
      } else if (
        candidate.opening.ply === parent.opening.ply &&
        candidate.opening.color === opening.color &&
        parent.opening.color !== opening.color
      ) {
        // same line saved both ways: the one matching this colour wins over the agnostic one
        parent = candidate
      }
    }

    if (parent) {
      node.depth = parent.depth + 1
      parent.children.push(node)
    } else {
      roots.push(node)
    }

    placed.push(node)
  }

  return roots
}

/** Depth-first order, which is what the dropdown and the list want. */
export function flattenTree(nodes: OpeningNode[]): OpeningNode[] {
  return nodes.flatMap(node => [node, ...flattenTree(node.children)])
}

/** A node's own line plus every sub-variation below it. */
export function subtreeOpenings(node: OpeningNode): OpeningLine[] {
  return [node.opening, ...node.children.flatMap(subtreeOpenings)]
}

/**
 * A game belongs to a variation when it reached that line or any of its
 * sub-variations — so a parent's totals always cover its children.
 */
export function gameMatchesNode(game: GameRecord, keys: GameKeys, node: OpeningNode): boolean {
  return subtreeOpenings(node).some(opening => gameMatchesOpening(game, keys, opening))
}

/* -------------------------------------------------- walking on past a saved line */

/**
 * The half-move a game stands at once it has reached `opening` and then played `then`,
 * or null when it did not. No opening is the starting position.
 *
 * shortcut: `then` is matched as the moves were played, so a transposition inside it is
 * another branch; match by position if the same idea keeps showing up as two rows.
 */
export function playedAfter(
  game: GameRecord,
  keys: GameKeys,
  opening: OpeningLine | null,
  then: string[],
): number | null {
  const from = opening ? reachedAt(keys, opening) : 0
  if (from === null || !then.every((san, i) => game.moves[from + i] === san)) return null
  return from + then.length
}

export interface MoveBranch {
  /** Up to and including the move that makes it a branch. */
  moves: string[]
  /** Your saved moves there, when it was you who left them; empty for the opponent's. */
  instead: string[]
  games: GameRecord[]
  /** How many of them reached no saved sub-variation. */
  unsaved: number
  /** Games that played it and went on into a saved line: counted in that line's row, not here. */
  onward: number
}

export interface Branches {
  /** The saved line the position stood on is itself, past the one that was picked. */
  at: OpeningNode | null
  moves: MoveBranch[]
  /** The saved lines these games reached next, each game in one row only. */
  lines: { node: OpeningNode; games: GameRecord[] }[]
  /** Games over before anybody played a move that branches. */
  ended: GameRecord[]
}

/** The side you had in all of these games, or null when it was not always the same one. */
export function sideOf(games: GameRecord[]): GameRecord['color'] | null {
  const color = games[0]?.color ?? null
  return games.every(game => game.color === color) ? color : null
}

/** Who played the last of this many half-moves. */
const moverAt = (ply: number) => (ply % 2 === 1 ? 'white' : 'black')

/** The saved sub-variations' own moves past `opening`. */
function savedBelow(opening: OpeningNode | null): string[][] {
  return opening?.children.map(child => child.opening.moves.slice(opening.opening.ply)) ?? []
}

/** What the saved lines play where the last of `moves` was played instead. */
function savedInstead(saved: string[][], moves: string[]): string[] {
  const before = moves.slice(0, -1)
  return [...new Set(saved.filter(line => isParentLine(before, line)).map(line => line[before.length]))]
}

/**
 * Whether the last of `moves`, played from half-move `from`, is a branch to show.
 *
 * The opponent's move is one unless it is on the way to a saved line. Yours is one only
 * when it leaves a saved line: with nothing saved there it is simply what you play, so it
 * is part of the way to their reply. Where you had both sides every move counts.
 */
function isBranch(saved: string[][], from: number, moves: string[], side: GameRecord['color'] | null) {
  if (saved.some(line => isParentLine(moves, line))) return false
  if (moverAt(from + moves.length) !== side) return true
  const instead = savedInstead(saved, moves)
  return instead.length > 0 && !instead.includes(moves[moves.length - 1])
}

/** The branch above this one: what Back returns to. */
export function branchAbove(
  opening: OpeningNode | null,
  then: string[],
  side: GameRecord['color'] | null,
): string[] {
  let above = then.slice(0, -1)
  const saved = savedBelow(opening)
  const from = opening?.opening.ply ?? 0
  while (above.length > 0 && !isBranch(saved, from, above, side)) above = above.slice(0, -1)
  return above
}

/**
 * Where games went from a position: `opening` and then `then`, over games already there.
 *
 * A branch ends where somebody left the saved lines (`isBranch`) and counts the games
 * that played it and stayed out of the saved lines; one that went on into a saved line
 * is counted in that line's row and only tallied here as `onward`. On the line itself one is
 * left out when a saved sub-variation already covers all its
 * games, and `lines` holds only games no sub-variation claims, or the rows would repeat
 * the sub-variations listed beside them.
 */
export function branchesFrom(
  nodes: OpeningNode[],
  opening: OpeningNode | null,
  then: string[],
  games: GameRecord[],
  keysOf: (game: GameRecord) => GameKeys,
): Branches {
  const moves = new Map<string, MoveBranch>()
  const lines = new Map<string, Branches['lines'][number]>()
  const ended: GameRecord[] = []
  // games that went on into a saved line, by the move, before that move had a row
  const onward = new Map<string, number>()
  const side = sideOf(games)
  // further down, the saved lines are not rows beside these, so nothing is skipped for them
  const below = then.length === 0 ? savedBelow(opening) : []
  const from = (opening?.opening.ply ?? 0) + then.length
  let at: OpeningNode | null = null

  for (const game of games) {
    const keys = keysOf(game)
    const ply = playedAfter(game, keys, opening?.opening ?? null, then)
    if (ply === null) continue // it reached only a sub-variation, which has its own row

    const saved =
      then.length === 0 &&
      (opening?.children.some(child => gameMatchesNode(game, keys, child)) ?? false)
    const route = openingRoute(nodes, game, keys)
    if (then.length > 0) at = route.findLast(arrival => arrival.ply === ply)?.node ?? at

    let end = ply + 1
    while (
      end <= game.moves.length &&
      !isBranch(below, from, game.moves.slice(ply, end), side)
    ) {
      end++
    }
    const first = route.find(arrival => arrival.ply > ply)
    if (!saved && first) {
      // of several lines at one position, the most specific
      const { node } = route.findLast(arrival => arrival.ply === first.ply)!
      const line = lines.get(node.opening.id) ?? { node, games: [] }
      line.games.push(game)
      lines.set(node.opening.id, line)
      // from that line on, what they did is its own page's to show
      if (first.ply <= end) continue
      // branched here first and got there afterwards: the move row only says how many
      const played = game.moves.slice(ply, end).join(' ')
      const branch = moves.get(played)
      if (branch) branch.onward++
      else onward.set(played, (onward.get(played) ?? 0) + 1)
      continue
    }

    if (end > game.moves.length) {
      if (!saved) ended.push(game)
      continue
    }

    const played = game.moves.slice(ply, end)
    const branch = moves.get(played.join(' ')) ?? {
      moves: played,
      instead: moverAt(from + played.length) === side ? savedInstead(below, played) : [],
      games: [],
      unsaved: 0,
      onward: onward.get(played.join(' ')) ?? 0,
    }
    branch.games.push(game)
    if (!saved) branch.unsaved++
    moves.set(played.join(' '), branch)
  }

  const most = (a: { games: GameRecord[] }, b: { games: GameRecord[] }) =>
    b.games.length - a.games.length
  return {
    at,
    moves: [...moves.values()].filter(branch => branch.unsaved > 0).sort(most),
    lines: [...lines.values()].sort(most),
    ended,
  }
}

/**
 * A saved line's name seen from another: `with 6.e6` is half a name, so it is spelled out
 * from where it parts with `path`. `›` carries on down that path and `→` leaves it.
 */
export function lineNameFrom(nodes: OpeningNode[], path: OpeningNode[], node: OpeningNode): string {
  const chain = findPath(nodes, node.opening.id)
  const parts = Math.max(chain.findIndex((entry, i) => entry.opening.id !== path[i]?.opening.id), 0)
  const above = chain.slice(parts, -1).map(entry => entry.opening.name)
  const glyph = path.length > 0 && parts === path.length ? '›' : '→'
  return `${glyph} ${[...above, openingLabel(node.opening)].join(' › ')}`
}

/**
 * The saved lines a search finds: `matches` themselves, and `leads`, the lines above
 * them that have to be open for a match to be seen. Moves are read with or without
 * their numbers.
 */
export function searchLines(nodes: OpeningNode[], text: string, color: OpeningColor) {
  const words = text.trim().toLowerCase()
  const moves = words.replace(/\d+\s*(\.+|…)\s*/g, ' ').trim().replace(/\s+/g, ' ')
  const matches = new Set<string>()
  const leads = new Set<string>()

  const walk = (node: OpeningNode): boolean => {
    const { opening } = node
    const found =
      (color === 'any' || opening.color === 'any' || opening.color === color) &&
      (opening.name.toLowerCase().includes(words) ||
        (moves !== '' &&
          openingLines(opening).some(line =>
            ` ${line.moves.join(' ').toLowerCase()}`.includes(` ${moves}`),
          )))
    const below = node.children.map(walk).some(Boolean)
    if (found) matches.add(opening.id)
    if (below) leads.add(opening.id)
    return found || below
  }
  nodes.forEach(walk)
  return { matches, leads }
}

/* --------------------------------------------------------- how a game got here */

export interface Arrival {
  node: OpeningNode
  /** Half-moves played when the game first stood in one of this opening's positions. */
  ply: number
  /**
   * Whether the game played this opening's **main** move order to get there.
   *
   * The main line and not any of the other ways in, which is the whole point and was
   * got wrong first: once the Queen's Gambit route into the Panov is written down as a
   * Panov line, a game playing it would count as having played the Panov and the route
   * would stop saying where it came from — silencing exactly the thing the alternates
   * were added to catch. Writing a transposition down does not stop it being one; it
   * makes it one you know about.
   */
  played: boolean
  /**
   * The lines this one is nested under that the game never stood in — the rest of its
   * name, which a transposition into a sub-variation otherwise leaves unsaid.
   *
   * `5. c3` is a child of `with 4.Nf3`, and a game that plays 4.c3 and only then Nf3
   * lands in it without ever standing in its parent. The route had nothing to say about
   * that, so it read `Caro Kann › Exchange Variation → 5. c3` — and the arrow was in the
   * wrong place twice over: the Caro-Kann and the Exchange were played normally, and the
   * thing after the arrow is half a name. Which 5.c3? The one under 4.Nf3, which is the
   * only part of the whole line that *is* different.
   *
   * Empty on an arrival the game played into, always: playing a line's own moves means
   * standing in every position above it, so its ancestors are arrivals in their own
   * right. It fills only where a transposition skipped a level.
   */
  under: OpeningNode[]
}

/**
 * Every saved opening the game actually reached, in the order it reached them.
 *
 * This replaced `matchingPath`, which asked `gameMatchesNode` — the **subtree** test —
 * and so named parents the game had never been anywhere near. A Panov reached through a
 * Queen's Gambit move order read `Caro Kann › Exchange Variation › Panov Attack`,
 * because the Panov sits under the Caro-Kann in the tree and a parent matches whenever
 * any child does. That roll-up is right for counting, where a parent's totals have to
 * cover its children, and flatly wrong for naming: the game never played 1.e4 c6.
 *
 * So each node is tested against its own positions, and the result is sorted by when the
 * game got there rather than by where the node sits. A normal game comes out exactly as
 * it did before, because it really did pass through every line on its chain.
 *
 * What it cannot drop is the **name** of a line it did reach. A sub-variation is named by
 * its chain, so an arrival whose parents were skipped carries them in `under` — unreached,
 * and still part of what the thing is called. Each one is spelled out once: an ancestor
 * already in the route, or already written out under an earlier arrival, is not repeated.
 */
export function openingRoute(nodes: OpeningNode[], game: GameRecord, keys: GameKeys): Arrival[] {
  const arrivals: Arrival[] = []

  for (const node of flattenTree(nodes)) {
    if (!gameMatchesOpening(game, keys, node.opening)) continue
    const ply = reachedAt(keys, node.opening)
    if (ply === null) continue

    arrivals.push({
      node,
      ply,
      played: node.opening.moves.every((san, index) => game.moves[index] === san),
      under: [],
    })
  }

  // when two lines name the same position, the longer one is the more specific thing
  // to have reached, so it reads second
  arrivals.sort(
    (a, b) =>
      a.ply - b.ply ||
      a.node.opening.ply - b.node.opening.ply ||
      a.node.opening.name.localeCompare(b.node.opening.name),
  )

  // in route order, so an ancestor is spelled out by the first arrival that needs it
  const said = new Set(arrivals.map(arrival => arrival.node.opening.id))
  return arrivals.map(arrival => {
    const under = findPath(nodes, arrival.node.opening.id)
      .slice(0, -1)
      .filter(above => !said.has(above.opening.id))

    for (const above of under) said.add(above.opening.id)
    return { ...arrival, under }
  })
}

export interface RouteStep {
  name: string
  /** Reached from the step before it by a move order that is not its own. */
  transposed: boolean
  /**
   * A line the game never stood in, carried along to spell out the one it did.
   *
   * Part of the name *after* an arrow rather than a step of the route, which is what
   * lets the sentence on hover say the whole destination: the run of a transposition is
   * its arrow step and every `under` step up to the first one that is not.
   */
  under: boolean
  /** Which side the line is saved for, drawn as a dot rather than said in brackets. */
  color: OpeningColor
}

/**
 * The route as names, with no colour in any of them.
 *
 * The first step is never a transposition however it was reached: there is nothing
 * saved in front of it to have come *from*, and an arrow with one end is a claim the
 * route cannot support. So the arrow always sits between two names and always means
 * "from this, into that".
 *
 * **The arrow fires once per divergence, at the front of the name it landed in.** An
 * arrival that skipped its parents brings them with it, and those are not jumps of their
 * own — they are the rest of one destination, so they read `›` and the arrow sits before
 * the first of them: `Caro Kann › Exchange Variation › 4.c3 → with 4.Nf3 › 5. c3`.
 *
 * Nor is *carrying on down* a jump. Once a game has transposed into a line, every deeper
 * line on the same chain is also one it did not play in its own order — so the route
 * drew an arrow at each of them and said "transposed" three times about one move order.
 * A line whose own parent is the step before it, with nothing unsaid in between, reads
 * `›`: the divergence already has its arrow, further up.
 *
 * Two *unrelated* transpositions still get an arrow each, which is the point of hanging
 * this off the chain rather than off a flag saying the route has gone astray.
 */
export function routeSteps(arrivals: Arrival[]): RouteStep[] {
  const steps: RouteStep[] = []
  let previous: Arrival | null = null

  for (const arrival of arrivals) {
    const carries = arrival.under.length > 0
    const onwards =
      previous !== null &&
      !carries &&
      isParentLine(previous.node.opening.moves, arrival.node.opening.moves)

    const lines = [...arrival.under, arrival.node].map(node => node.opening)
    for (const [at, line] of lines.entries()) {
      steps.push({
        /*
          The bare name. The colour used to be glued on here by `openingLabel`, which
          put `(Black)` on all four steps of a four-step route — and the game it is
          drawn under already says which colour you were. It is a dot on the first step
          that has one now, drawn by `OpeningRoute`.
        */
        name: line.name,
        transposed: steps.length > 0 && at === 0 && !arrival.played && !onwards,
        under: at < arrival.under.length,
        color: line.color,
      })
    }

    previous = arrival
  }

  return steps
}

/** Whether the game played its way into this part of the repertoire at all. */
export function arrivedPlayed(arrivals: Arrival[], node: OpeningNode): boolean {
  const below = new Set(subtreeOpenings(node).map(opening => opening.id))
  return arrivals.some(arrival => below.has(arrival.node.opening.id) && arrival.played)
}

/**
 * `Queen's Gambit Declined › Exchange Variation → Panov Attack`.
 *
 * The separator carries the fact: `›` is a line you played into, `→` is one you
 * transposed into. A game with nothing to report reads exactly as it always has.
 */
export function routeText(steps: RouteStep[]): string {
  return steps
    .map((step, index) => (index === 0 ? step.name : `${step.transposed ? '→' : '›'} ${step.name}`))
    .join(' ')
}

/** The chain of variations from a root down to `id`, for breadcrumbs. */
export function findPath(nodes: OpeningNode[], id: string): OpeningNode[] {
  for (const node of nodes) {
    if (node.opening.id === id) return [node]
    const below = findPath(node.children, id)
    if (below.length > 0) return [node, ...below]
  }
  return []
}

/**
 * A stored line in the shape the code expects, whatever shape it was written in.
 *
 * Openings were the one collection without a normaliser — the read was a bare cast,
 * which was fine while the type was six required fields and stopped being fine when a
 * study was written on them. Same habit as `normalizePattern` and `normalizePlan`:
 * converted on read rather than migrated, so the 65 lines saved before any of this
 * existed need nothing done to them.
 */
/**
 * What of an opening actually goes to Firestore.
 *
 * The same job `patternBody` and `studyBody` do, and it exists for two reasons. `keys`
 * is derived on read and must never be stored, or a stale copy would outlive the lines
 * it was computed from; and `alts` is optional, so it has to be set or left out and
 * never assigned `undefined`, which rejects the whole document rather than the field.
 */
export function openingBody(opening: NewOpeningLine): NewOpeningLine {
  const body: NewOpeningLine = {
    name: opening.name,
    pgn: opening.pgn,
    moves: opening.moves,
    positionKey: opening.positionKey,
    ply: opening.ply,
    color: opening.color,
  }

  if (opening.alts && opening.alts.length > 0) body.alts = opening.alts
  const tags = readTags(opening.tags)
  if (tags.length > 0) body.tags = tags

  return body
}

/** The highest saved lines carrying any of these tags, as nodes of the tree. */
export function openingTagNodes(tree: OpeningNode[], ids: string[]): OpeningNode[] {
  // the highest tagged line of each branch only: a line's games already include those under it
  return tree.flatMap(node =>
    node.opening.tags?.some(tag => ids.includes(tag)) ? [node] : openingTagNodes(node.children, ids),
  )
}

/** Every tag the saved lines carry, with how many carry it. */
export function openingTagsInUse(openings: OpeningLine[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const line of openings) for (const id of line.tags ?? []) counts.set(id, (counts.get(id) ?? 0) + 1)
  return counts
}

export function normalizeOpening(raw: Omit<OpeningLine, 'keys'>): OpeningLine {
  const alts = Array.isArray(raw.alts)
    ? raw.alts.filter(
        (alt): alt is AltLine =>
          Boolean(alt) && typeof alt.positionKey === 'string' && Array.isArray(alt.moves),
      )
    : []

  /*
    `keys` is derived here and nowhere else, so the match is one `some` over an array
    rather than a walk of the alternates on every one of 72 openings against every one of
    a thousand games. A line with no alternates has exactly the one key it always had,
    which is why none of the documents written before this needed touching.
  */
  const keys = [...new Set([raw.positionKey, ...alts.map(alt => alt.positionKey)])]

  // a family, from before families became tags, reads forward as the tag of its name
  const legacy = (raw as { family?: unknown }).family
  const tags = readTags([...(raw.tags ?? []), ...(typeof legacy === 'string' ? [legacy] : [])])
  const read: OpeningLine = { ...raw, alts, keys, study: normalizeStudy(raw.study) }
  delete (read as { family?: unknown }).family
  if (tags.length > 0) read.tags = tags
  else delete read.tags
  // a line with no other way in carries no empty array to be read back as one
  if (alts.length === 0) delete read.alts

  return read
}

/* ------------------------------------------- as deep as the games allow */

/** The fewest games a line needs to be a row of the rating table. */
export const MIN_ROW_GAMES = 5

export interface SubvariationRow {
  /** Root first, ending at the line the row is about. */
  chain: OpeningNode[]
  /** The games counted under it. */
  gameIds: string[]
  /** How many of them reached the line by a move order that is not its own. */
  transposed: number
}

/**
 * The selection's games, each at the most specific line that still has enough of them.
 *
 * Two answers were wrong first. Every game at its leaf is a list of one-game rows —
 * anecdotes, not a ranking. Every game cut two levels down is a ranking of lines too
 * broad to act on: the Exchange Variation at −3 over sixty games hid a move order at −57.
 *
 * A line **holds** every game that reached it or anything under it — what the breakdown
 * table counts, transpositions included. The rows are the lines still holding `minimum`
 * once every game sits at the deepest of them it reached — on a tie the one it reached
 * later, since where a game ends up is more specific than the move order it left: the
 * thinnest is dropped and its games re-filed, one line at a time, until each row stands.
 * So a game falls back to *another line it reached*, not only to its tree parent — the
 * Panov games whose own branch is too thin fall to the Exchange line they also reached —
 * and the answer is the same at the top level as with a parent picked.
 *
 * A parent is a row under its own name beside the children that stand on their own, and
 * no line is a row twice. `few` is games that reached something under the selection that
 * never held five; `leftover` is the games that reached nothing under it.
 */
export function groupBySubvariation(
  nodes: OpeningNode[],
  selection: OpeningNode[],
  games: { id: string; arrivals: Arrival[] }[],
  minimum: number = MIN_ROW_GAMES,
): { rows: SubvariationRow[]; leftover: string[]; few: string[] } {
  const prefix = selection.map(node => node.opening.id)
  const chains = new Map<string, OpeningNode[]>()
  // per game: every line under the selection it held, with the ply it got there
  const held: { id: string; arrivals: Arrival[]; at: Map<string, number> }[] = []
  const leftover: string[] = []

  for (const game of games) {
    const at = new Map<string, number>()
    for (const arrival of game.arrivals) {
      const path = findPath(nodes, arrival.node.opening.id)
      if (path.length <= selection.length) continue
      if (!prefix.every((id, index) => path[index]?.opening.id === id)) continue
      for (let depth = selection.length; depth < path.length; depth++) {
        const id = path[depth].opening.id
        chains.set(id, path.slice(0, depth + 1))
        at.set(id, Math.max(at.get(id) ?? -1, arrival.ply))
      }
    }
    if (at.size === 0) leftover.push(game.id)
    else held.push({ ...game, at })
  }

  const candidates = new Set<string>()
  const holding = new Map<string, number>()
  for (const game of held) for (const id of game.at.keys()) holding.set(id, (holding.get(id) ?? 0) + 1)
  for (const [id, count] of holding) if (count >= minimum) candidates.add(id)

  const place = (game: (typeof held)[number]) => {
    // deepest first; at one depth the line it reached later, transpositions included
    let best: string | null = null
    for (const [id, ply] of game.at) {
      if (!candidates.has(id)) continue
      const depth = chains.get(id)!.length
      const bestDepth = best ? chains.get(best)!.length : -1
      if (depth > bestDepth || (depth === bestDepth && ply > game.at.get(best!)!)) best = id
    }
    return best
  }

  let placed = new Map<string, (typeof held)[number][]>()
  for (;;) {
    placed = new Map()
    for (const game of held) {
      const id = place(game)
      if (id) placed.set(id, [...(placed.get(id) ?? []), game])
    }
    let thinnest: string | null = null
    for (const id of candidates) {
      const count = placed.get(id)?.length ?? 0
      if (count >= minimum) continue
      const least = thinnest ? (placed.get(thinnest)?.length ?? 0) : Infinity
      if (count < least || (count === least && chains.get(id)!.length > chains.get(thinnest!)!.length)) thinnest = id
    }
    if (!thinnest) break
    candidates.delete(thinnest)
  }

  const rows: SubvariationRow[] = [...placed].map(([id, group]) => ({
    chain: chains.get(id)!,
    gameIds: group.map(game => game.id),
    transposed: group.filter(game => {
      const reached = game.arrivals.find(arrival => arrival.node.opening.id === id)
      return !reached || !reached.played
    }).length,
  }))
  const few = held.filter(game => place(game) === null).map(game => game.id)

  return { rows, leftover, few }
}
