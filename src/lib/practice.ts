/**
 * A game against Maia from a position you once had: the moves, the two clocks and how it
 * ends. Everything here takes the time as an argument and returns a new game, so the
 * screen only has to say what happened and when.
 */
import { Chess } from 'chess.js'
import { parseTimeControl } from './clocks'
import type { BoardMove } from '@/components/Board'
import type { Color, GameRecord, GameResult, PracticeEnding, PracticeGame } from '@/types/chess'

export interface LiveGame {
  startFen: string
  fen: string
  /** Your side. */
  color: Color
  sans: string[]
  /** The squares of the last move, for the board to wash. */
  last: string[]
  /** Seconds left for each side as of `since`, or null without a clock. */
  clocks: Record<Color, number> | null
  increment: number
  /** When the side to move started thinking. */
  since: number
  over: { result: GameResult; ending: PracticeEnding } | null
  tookBack: boolean
}

const other = (color: Color): Color => (color === 'white' ? 'black' : 'white')
const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white')

/** `control` is a stored id, `600+5`, or empty for no clock. */
export function startGame(fen: string, color: Color, control: string, at: number): LiveGame {
  const clock = parseTimeControl(control)
  return {
    startFen: fen,
    fen,
    color,
    sans: [],
    last: [],
    clocks: clock ? { white: clock.base, black: clock.base } : null,
    increment: clock?.increment ?? 0,
    since: at,
    over: null,
    tookBack: false,
  }
}

/** The position with its history, which is what a repetition is read from. */
function replay(fen: string, sans: string[]): Chess {
  const chess = new Chess(fen)
  for (const san of sans) chess.move(san)
  return chess
}

/** Seconds left for one side now. Null without a clock. */
export function clockAt(game: LiveGame, side: Color, at: number): number | null {
  if (!game.clocks) return null
  const running = !game.over && turnOf(game.fen) === side
  return Math.max(0, game.clocks[side] - (running ? Math.max(0, at - game.since) / 1000 : 0))
}

/** The clocks stopped where they stand, for an ending that comes in the middle of a think. */
function stopped(game: LiveGame, at: number): LiveGame['clocks'] {
  return game.clocks && { white: clockAt(game, 'white', at)!, black: clockAt(game, 'black', at)! }
}

/**
 * The game ended on time if the side to move has run out, and the same game otherwise.
 * Against a lone king running out is a draw, since nothing it has could ever mate.
 */
export function checkFlag(game: LiveGame, at: number): LiveGame {
  const side = turnOf(game.fen)
  if (game.over || clockAt(game, side, at) !== 0) return game

  const winner = other(side)
  const pieces = game.fen.split(' ')[0].replace(winner === 'white' ? /[^A-Z]/g : /[^a-z]/g, '')
  const result = pieces.length === 1 ? 'draw' : winner === game.color ? 'win' : 'loss'
  return { ...game, clocks: stopped(game, at), over: { result, ending: 'time' } }
}

function endingOf(chess: Chess, mover: Color, color: Color): LiveGame['over'] {
  if (chess.isCheckmate()) return { result: mover === color ? 'win' : 'loss', ending: 'checkmate' }
  if (chess.isStalemate()) return { result: 'draw', ending: 'stalemate' }
  if (chess.isInsufficientMaterial()) return { result: 'draw', ending: 'insufficient material' }
  if (chess.isThreefoldRepetition()) return { result: 'draw', ending: 'repetition' }
  if (chess.isDrawByFiftyMoves()) return { result: 'draw', ending: 'fifty moves' }
  return null
}

/** A move by whoever is to move. One that came too late, or is not legal, changes nothing more. */
export function makeMove(game: LiveGame, move: BoardMove, at: number): LiveGame {
  const current = checkFlag(game, at)
  if (current.over) return current

  const mover = turnOf(current.fen)
  const chess = replay(current.startFen, current.sans)
  let played
  try {
    played = chess.move(move)
  } catch {
    return current
  }

  const clocks = stopped(current, at)
  if (clocks) clocks[mover] += current.increment

  return {
    ...current,
    fen: chess.fen(),
    sans: [...current.sans, played.san],
    last: [played.from, played.to],
    clocks,
    since: at,
    over: endingOf(chess, mover, current.color),
  }
}

export function resign(game: LiveGame, at: number): LiveGame {
  if (game.over) return game
  return { ...game, clocks: stopped(game, at), over: { result: 'loss', ending: 'resignation' } }
}

/** How many half-moves taking back undoes: to your last turn, or none when there is none. */
export function takeBackPlies(game: LiveGame): number {
  const plies = turnOf(game.fen) === game.color ? 2 : 1
  return game.over || game.sans.length < plies ? 0 : plies
}

/** Back to your last turn. The clocks stay where they are: the time was spent. */
export function takeBack(game: LiveGame, at: number): LiveGame {
  const plies = takeBackPlies(game)
  if (plies === 0) return game

  const sans = game.sans.slice(0, -plies)
  const chess = replay(game.startFen, sans)
  const last = chess.history({ verbose: true }).at(-1)
  return {
    ...game,
    fen: chess.fen(),
    sans,
    last: last ? [last.from, last.to] : [],
    clocks: stopped(game, at),
    since: at,
    tookBack: true,
  }
}

/** The longest Maia sits on one move. Longer is faithful to a person and dull to wait for. */
const MAX_THINK = 12

/**
 * How many seconds Maia takes over a move. It answers in a few hundredths, which would
 * make its clock decoration, so it spends what a person would: a slice of what it has
 * left, more or less by `roll` (0 to 1), and less of it the fewer moves there are to
 * choose from, so getting out of check or a lone king's step comes quickly.
 */
export function thinkTime(game: LiveGame, roll: number): number {
  const left = game.clocks?.[turnOf(game.fen)]
  if (left === undefined) return 1 + roll * 2

  const choice = Math.min(1, new Chess(game.fen).moves().length / 20)
  const usual = (left / 75 + game.increment * 0.4) * choice
  return Math.min(MAX_THINK, left * 0.3, Math.max(0.4, usual * (0.3 + 1.4 * roll)))
}

/** The positions before the one on the board, oldest first: Maia reads the last eight. */
export function priorFens(before: string[], game: LiveGame): string[] {
  const chess = new Chess(game.startFen)
  const fens = [...before, chess.fen()]
  for (const san of game.sans) {
    chess.move(san)
    fens.push(chess.fen())
  }
  return fens.slice(-8, -1)
}

/** Your tries at one position, newest first. */
export function triesAt(game: GameRecord | undefined, fen: string): PracticeGame[] {
  return Object.values(game?.practice ?? {})
    .filter(played => played.fen === fen)
    .sort((a, b) => b.at - a.at)
}

/** The games with one more try on them, for a page holding the list. */
export function withTry(games: GameRecord[], gameId: string, played: PracticeGame): GameRecord[] {
  return games.map(game =>
    game.id === gameId
      ? { ...game, practice: { ...game.practice, [String(played.at)]: played } }
      : game,
  )
}
