/**
 * Guess the next move, over a game somebody else played.
 *
 * A model game is kept because of what it shows, and the way you find out whether you
 * actually have it is to be put back in the position and asked what was played. So the
 * game is dealt out from **the move it is marked to start on** — `startPly`, which is
 * where its author pointed the board and therefore the position the game is kept *for* —
 * and from there every move of your side is asked for one at a time, with the opponent's
 * replies played from the game itself.
 *
 * **A wrong guess does not end the run**, and that is the one place this differs from the
 * pattern drill's line card. That one stops at the first miss, which is right for a four
 * move idea you either know or do not. A model game is forty moves, and stopping at the
 * first would measure the first gap and leave everything after it unmeasured for ever —
 * so the move is shown, it goes down as a miss, and the game carries on. Which is what
 * makes the record worth having: it says *where* a game stops being remembered, not
 * whether you got to the end of it.
 *
 * The record is per ply, in `drills` on the game, keyed by the move's own index in the
 * line — the shape `drills` already takes on a game and on a guide, where a `merge` write
 * on a map field merges keys, so one answered move never clears the rest. Everything the
 * page reports is derived from it: how many times you have played the game through, how
 * much of it you find, and which moves you keep missing.
 */
import { lineHome, lineTree } from './pattern'
import {
  colorAt,
  fenAt,
  mainLine,
  mainLineFrom,
  moveNumberAt,
  nodeAt,
  START_FEN,
} from './movetree'
import { sideToMove } from './board'
import type { Color, DrillStat, ModelGame } from '@/types/chess'

/**
 * A game laid out as a drill: where it opens, which side you are, and what follows.
 *
 * `start` is the absolute ply the board opens on, so a move's record key is `start + i`
 * and survives the board being opened somewhere else later. Re-pasting the PGN does move
 * the plies, and that is the honest consequence: a game whose moves have changed is not
 * the game you had learned.
 */
export interface ModelDrill {
  /** The position the board opens on. */
  fen: string
  /** Which end it is read from, and therefore which plies are yours. */
  orientation: Color
  /** How many moves were played before the position it opens on. */
  start: number
  /** Every move from there on, yours and theirs alternating. */
  moves: string[]
  /**
   * What is written on each of those moves, aligned with `moves`, null where nothing is.
   *
   * The commentary is the reason a model game is kept, and the moment it is worth reading
   * is the one right after you have been asked for that move — so it is carried here
   * rather than looked up by the screen, which has no tree of its own: the board it draws
   * holds only the moves you have been shown.
   */
  comments: (string | null)[]
}

/**
 * The game as a drill, or null where there is nothing to ask.
 *
 * Null for a game with no moves after the ply it opens on: a position on its own is a
 * perfectly good thing to keep — a diagram out of a book — and there is simply no next
 * move to guess.
 */
export function modelDrill(game: ModelGame): ModelDrill | null {
  let fen: string
  let nodes: { san: string; comment?: string }[]
  let start: number

  try {
    const tree = lineTree(game.line)
    const home = lineHome(tree, game.line.startPly)
    const at = nodeAt(tree, home)
    fen = fenAt(tree, home)
    // what follows the ply the board opens on, down the game's own main line
    // no node at the home path means the board opens at the start, so the whole main
    // line is what follows it
    const first = at ? at : tree.children[0]
    nodes = at ? mainLineFrom(at).slice(1) : first ? mainLineFrom(first) : []
    start = mainLine(tree).length - nodes.length
  } catch {
    return null
  }

  if (nodes.length === 0) return null

  return {
    fen,
    orientation: game.line.orientation ?? 'white',
    start,
    moves: nodes.map(node => node.san),
    comments: nodes.map(node => node.comment?.trim() || null),
  }
}

/**
 * Whether move `index` of the drill is one of yours.
 *
 * The line alternates from the position it opens on, so the whole answer is who is to
 * move there — the rule `yoursAt` already states for a pattern's line. A game marked to
 * start on the opponent's move opens with their move played for you, which is the same
 * thing that happens at every other step.
 */
export function yoursAt(drill: ModelDrill, index: number): boolean {
  const youStart = sideToMove(drill.fen) === drill.orientation
  return youStart === (index % 2 === 0)
}

/** The key one move's record is filed under: its own ply in the game. */
export function plyKey(drill: ModelDrill, index: number): string {
  return String(drill.start + index)
}

/** The moves this game asks of you, as indices into `drill.moves`. */
export function askedOf(drill: ModelDrill): number[] {
  return drill.moves.map((_, index) => index).filter(index => yoursAt(drill, index))
}

/**
 * One attempt folded into what was already there.
 *
 * Deliberately **not** `reschedule`: that one puts a card on a ladder, and the unit being
 * scheduled here is the game rather than the move — you sit down and play a game through,
 * you do not meet its 23rd move on its own. So there is no `due`, and the record is the
 * measurement and nothing else: attempts, how many of them you found, when, and whether
 * the last one was right. What to drill next is read off those rather than written into
 * them, which is the rule the whole analysis layer follows.
 */
export function recordAttempt(stat: DrillStat | null, correct: boolean, now: number): DrillStat {
  return {
    attempts: (stat?.attempts ?? 0) + 1,
    correct: (stat?.correct ?? 0) + (correct ? 1 : 0),
    lastAt: now,
    lastCorrect: correct,
  }
}

/** One move of a game, with your record on it. */
export interface ModelRecallMove {
  /** Where it sits in `drill.moves`. */
  index: number
  /** Its own ply in the game, which is what the record is keyed by. */
  ply: number
  san: string
  /** How it reads as a move — `11…cxd5`. */
  label: string
  stat: DrillStat | null
}

/**
 * How well a game is remembered, read off the per-move records.
 *
 * `runs` is the number of attempts at the **first move you are asked for**, because
 * reaching that move is what starting a run means — a figure that costs nothing and
 * cannot disagree with the records it is read from, where a stored counter could. It is
 * the same habit as `materialByPly`: the answer was already on disk.
 *
 * `found` is over every attempt at every move rather than over the last run, so it is
 * your record on this game and not your score last Tuesday. The last run is `lastFound`,
 * which is the figure you actually want after playing one.
 */
export function recallOf(
  game: ModelGame,
  drill: ModelDrill,
): {
  asked: number
  /** Moves that have been put to you at least once. */
  seen: number
  runs: number
  attempts: number
  found: number
  /** The share of every attempt you have found, 0–100, or null before the first one. */
  share: number | null
  /** When it was last drilled, or null. */
  lastAt: number | null
  /** How many of the moves you found the last time each was asked. */
  lastFound: number
  /** Every asked move, with its record — the list the panel draws. */
  moves: ModelRecallMove[]
} {
  const drills = game.drills ?? {}
  const start = (game.line.startFen ?? '').trim() || START_FEN

  const moves: ModelRecallMove[] = askedOf(drill).map(index => {
    const ply = drill.start + index
    const san = drill.moves[index]
    const number = moveNumberAt(start, ply)
    const black = colorAt(start, ply) === 'black'

    return {
      index,
      ply,
      san,
      label: `${number}${black ? '…' : '.'}${san}`,
      stat: drills[String(ply)] ?? null,
    }
  })

  const seen = moves.filter(move => move.stat !== null)
  const attempts = seen.reduce((total, move) => total + (move.stat?.attempts ?? 0), 0)
  const found = seen.reduce((total, move) => total + (move.stat?.correct ?? 0), 0)
  const lastAt = seen.reduce((latest, move) => Math.max(latest, move.stat?.lastAt ?? 0), 0)

  return {
    asked: moves.length,
    seen: seen.length,
    runs: moves[0]?.stat?.attempts ?? 0,
    attempts,
    found,
    share: attempts > 0 ? Math.round((found / attempts) * 100) : null,
    lastAt: lastAt > 0 ? lastAt : null,
    lastFound: seen.filter(move => move.stat?.lastCorrect).length,
    moves,
  }
}

/**
 * The moves of a game you keep missing, worst first.
 *
 * Only moves that have actually been asked, because a move nobody has been put is not a
 * gap — it is a move nobody has been put, and folding those in would make a game you have
 * never drilled look like the one you remember least. A move missed last time leads the
 * ones merely missed sometimes: six right and one wrong reads the same whichever order
 * they came in, and the order is the one thing a rate cannot say — the drill's own rule,
 * one level down.
 */
export function weakMoves(moves: ModelRecallMove[]): ModelRecallMove[] {
  return moves
    .filter(move => move.stat !== null && move.stat.correct < move.stat.attempts)
    .sort((a, b) => {
      const miss = (move: ModelRecallMove) =>
        1 - (move.stat as DrillStat).correct / (move.stat as DrillStat).attempts
      return (
        Number((b.stat as DrillStat).lastCorrect === false) -
          Number((a.stat as DrillStat).lastCorrect === false) ||
        miss(b) - miss(a) ||
        a.ply - b.ply
      )
    })
}

/**
 * What a game's row reports about recall: nothing at all until it has been drilled.
 *
 * A `0%` on a game nobody has opened reads as a game you cannot remember, where the truth
 * is that nobody has asked — the same reason a panel's meta is absent rather than zero.
 */
export function recallLine(
  recall: ReturnType<typeof recallOf> | null,
): string | undefined {
  if (!recall || recall.runs === 0) return undefined
  return `${recall.lastFound} of ${recall.asked} found last time, ${recall.runs} run${
    recall.runs === 1 ? '' : 's'
  }`
}
