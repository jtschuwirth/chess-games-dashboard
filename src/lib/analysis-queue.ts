/**
 * One game at a time, both passes, with the rest of them waiting their turn: what every move
 * was worth, then what kind of mistake each marked move was, before the next game starts.
 *
 * Analysing a game from the dashboard means pointing at games from a list, and a list
 * invites pointing at several — so the second click cannot start a second run. There is
 * one Stockfish worker behind `lib/engine`, and two `analyzeGame` calls against it would
 * not merely be slow: whichever finished first calls `terminateEngine` in its `finally`,
 * which rejects everything the other one has in flight. The queue is what makes the
 * button safe to press twice.
 *
 * It lives in a module rather than in a component for the same reason the engine mode
 * does: the work is not the dashboard's state. A run started from a game list has to
 * survive opening one of those games to read it — which is exactly what you do while
 * waiting — and a loop living in a component that unmounted would keep writing to
 * Firestore with nothing on screen to say so.
 *
 * The engine is left running between games on purpose. Starting the worker costs a
 * second, and games from one opening share most of their early positions, so the FEN
 * cache is worth more than a clean slate here; the single-line searches of the first
 * pass do not depend on the hash the way a MultiPV one does. It is terminated when the
 * queue empties.
 */
import {
  AnalysisStopped,
  ENGINE_DEPTH,
  analyzeGame,
  buildAnnotatedPgn,
  isStale,
  type GameAnalysis,
} from './analysis'
import { terminateEngine } from './engine'
import { saveAnalysis, saveVerdicts } from './firestore'
import { isFault } from './review'
import { judgeGame, pendingPlies } from './verdict'
import type { GameRecord, MoveVerdict } from '@/types/chess'

/** The game being analysed now, and how far in it is. */
export interface ActiveRun {
  gameId: string
  /** On the second pass, reading what kind of mistake each marked move was. */
  reading: boolean
  /** Positions evaluated so far, or marked moves read. */
  done: number
  total: number
  /** Measured here rather than in a render, where reading the clock is not allowed. */
  elapsedMs: number
}

export interface QueueState {
  active: ActiveRun | null
  /** Game ids still to be started, in the order they will be. */
  waiting: string[]
  /** Why a run stopped, by game id, until that game is queued again. */
  failed: Record<string, string>
}

/** What a pass produced, to be laid over the game as it stands now. */
export interface Analysed {
  gameId: string
  changes: { analysis?: GameAnalysis; annotatedPgn?: string; verdicts?: Record<string, MoveVerdict> }
}

/** A game with what a pass produced laid over it; its other readings stay. */
export function withAnalysed(game: GameRecord, { gameId, changes }: Analysed): GameRecord {
  if (game.id !== gameId) return game
  const verdicts = changes.verdicts && { ...game.verdicts, ...changes.verdicts }
  return { ...game, ...changes, ...(verdicts && { verdicts }) }
}

const EMPTY: QueueState = { active: null, waiting: [], failed: {} }

/** For the server snapshot, which must be the same object every time it is asked for. */
export const IDLE_QUEUE: QueueState = EMPTY

let state: QueueState = EMPTY
const listeners = new Set<() => void>()

/**
 * Finished analyses go to whoever is listening rather than straight into a page's state.
 *
 * A listener is handed the analysis and the game id, not a `GameRecord`: the queue is
 * holding whatever that game looked like when it was enqueued, and a run takes minutes
 * — long enough for a review to have been written on it meanwhile. Merging onto the
 * current record is the caller's job, as it is for every other edit here.
 */
const watchers = new Set<(result: Analysed) => void>()

interface Job {
  userId: string
  game: GameRecord
}

const jobs: Job[] = []
let draining = false
/** `stop` sets it on the run in progress, which reads it between positions. */
let run = { stopped: false }

function publish(next: QueueState): void {
  state = next
  for (const listener of listeners) listener()
}

export function subscribeQueue(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function queueSnapshot(): QueueState {
  return state
}

/** Whether the engine is busy with a game, which nothing else should interrupt. */
export function queueBusy(): boolean {
  return state.active !== null
}

export function onAnalysed(watcher: (result: Analysed) => void): () => void {
  watchers.add(watcher)
  return () => watchers.delete(watcher)
}

/** Everything waiting, including whatever is running. */
function queued(gameId: string): boolean {
  return state.active?.gameId === gameId || jobs.some(job => job.game.id === gameId)
}

/**
 * Adds a game to the queue, and starts the queue if it is not already going.
 *
 * Enqueuing a game that is already in there does nothing, so a double click is one run
 * rather than two of the same game. A game that only lacks its second pass gets only that.
 */
export function enqueue(userId: string, game: GameRecord): void {
  if (queued(game.id)) return

  jobs.push({ userId, game })

  // a game being tried again should not still be showing why it failed last time
  const failed = { ...state.failed }
  delete failed[game.id]

  publish({ ...state, waiting: jobs.map(job => job.game.id), failed })
  void drain()
}

/**
 * Takes one game out: the one running is abandoned and the queue moves on, one still
 * waiting simply never starts. "Not this one" rather than "stop everything", which is
 * what a control on a row should mean.
 *
 * The game in progress is dropped from the state here rather than when the run actually
 * unwinds. A position takes something over a second and `analyzeGame` only looks at
 * `shouldStop` between them, so waiting for the unwind would leave the control saying
 * "Stop analysing" for a second after being pressed — which reads as a click that
 * missed. The run is already over as far as anything stored goes: a game writes nothing
 * until it is finished.
 */
export function stop(gameId: string): void {
  if (state.active?.gameId === gameId) {
    run.stopped = true
    publish({ ...state, active: null })
    return
  }

  const at = jobs.findIndex(job => job.game.id === gameId)
  if (at === -1) return

  jobs.splice(at, 1)
  publish({ ...state, waiting: jobs.map(job => job.game.id) })
}

/** Clears the queue and abandons the run in progress. */
export function stopAll(): void {
  jobs.length = 0
  run.stopped = true
  publish({ ...state, active: null, waiting: [] })
}

async function drain(): Promise<void> {
  if (draining) return
  draining = true

  while (jobs.length > 0) {
    const job = jobs.shift() as Job
    const current = { stopped: false }
    run = current
    const gameId = job.game.id

    /*
      Silent once the run has been stopped: the position already in flight still
      reports back when it lands, which would put a game the user has just stopped
      back on screen.
    */
    const follow = (reading: boolean, total: number) => {
      const startedAt = Date.now()
      const progress = (done: number) => {
        if (current.stopped) return
        publish({
          ...state,
          active: { gameId, reading, done, total, elapsedMs: Date.now() - startedAt },
          waiting: jobs.map(waiting => waiting.game.id),
        })
      }
      progress(0)
      return progress
    }
    const tell = (changes: Analysed['changes']) => {
      for (const watcher of watchers) watcher({ gameId, changes })
    }

    try {
      let game = job.game
      const again = game.analysis !== undefined && (isStale(game) || pendingPlies(game).length === 0)

      if (!game.analysis || again) {
        const progress = follow(false, game.moves.length)
        let done = 0
        const analysis = await analyzeGame(game, {
          depth: ENGINE_DEPTH,
          onPosition: () => progress(++done),
          shouldStop: () => current.stopped,
        })
        const annotatedPgn = buildAnnotatedPgn(game, analysis)
        // kept before the second pass, so stopping or failing there loses none of it
        await saveAnalysis(job.userId, gameId, analysis, annotatedPgn)
        game = { ...game, analysis, annotatedPgn }
        tell({ analysis, annotatedPgn })
      }

      const progress = follow(true, again ? game.analysis!.moves.filter(move => isFault(move.tag)).length : pendingPlies(game).length)
      const verdicts = await judgeGame(game, { force: again, signal: current, onProgress: progress })
      if (Object.keys(verdicts).length > 0) {
        await saveVerdicts(job.userId, gameId, verdicts)
        tell({ verdicts })
      }
    } catch (caught) {
      /*
        One game failing must not take the rest of the queue with it — the point of
        queueing twenty is to leave it running. Abandoning a game on purpose is not a
        failure and leaves nothing behind; anything else is recorded against that game,
        so the row can say what happened and offer to try again.

        `stopped` is checked as well as the exception type, because stopping is not
        the only way a run ends early: another screen calling
        `terminateEngine` rejects the position in flight with a plain error, and a game
        the user stopped themselves should not then be labelled as having failed.
      */
      if (!(caught instanceof AnalysisStopped) && !current.stopped) {
        publish({
          ...state,
          failed: {
            ...state.failed,
            [gameId]:
              caught instanceof Error ? caught.message : 'That analysis failed.',
          },
        })
      }
    }
  }

  draining = false
  publish({ ...state, active: null, waiting: [] })
  terminateEngine()
}
