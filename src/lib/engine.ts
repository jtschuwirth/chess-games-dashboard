/**
 * Stockfish 19 (lite, single-threaded) in a Web Worker.
 *
 * The single-threaded build is deliberate: the multi-threaded one needs
 * cross-origin isolation headers, which would constrain where this can be hosted.
 *
 * Requests are queued rather than rejected when the engine is busy, because
 * analysing a set of games means thousands of sequential positions.
 *
 * The same positions can be sent to `/api/engine` instead — see `setEngineMode`. That
 * exists for phones, where doing the work locally is slow and the browser suspends the
 * tab the moment you look away.
 */
import {
  MATE_SCORE,
  bestOf,
  type Candidate,
  type Candidates,
  type Evaluation,
} from './engine-protocol'

const WORKER_PATH = '/stockfish-19-lite-single.js'

export { MATE_SCORE, bestOf }
export type { Candidate, Candidates, Evaluation }

/** Where the work happens. */
export type EngineMode = 'browser' | 'server'

const MODE_KEY = 'engine-mode'

interface Job {
  fen: string
  depth: number
  /** How many candidate moves to ask for. 1 is an ordinary evaluation. */
  count: number
  resolve: (value: Candidates) => void
  reject: (error: Error) => void
  /**
   * Called as the search deepens, with everything known so far.
   *
   * It is what lets a board say `depth 14` and climb rather than sitting blank for a
   * second and a half, and what makes an eval bar move. Only the browser engine has it:
   * the service answers once, when it is done.
   */
  onProgress?: (candidates: Candidates) => void
  /**
   * Called off — the position moved on. The job is left to finish rather than killed,
   * since `terminateEngine` rejects everything in flight and the queue is shared, but
   * `stop` is posted so it ends at once and its answer is neither cached nor delivered.
   */
  cancelled?: boolean
}

/**
 * The signed-in user's token, so the service can tell it is us. Imported lazily to keep
 * the auth bundle out of anything that only wants an evaluation.
 */
async function idToken(): Promise<string | null> {
  try {
    const { auth } = await import('./firebase')
    return (await auth.currentUser?.getIdToken()) ?? null
  } catch {
    return null
  }
}

let worker: Worker | null = null
let ready: Promise<void> | null = null

const queue: Job[] = []
let running: Job | null = null

/**
 * The best line of each rank so far, rebuilt as the search deepens.
 *
 * A plain search labels nothing and is read as rank 1; a MultiPV one tags every `info`
 * line with its rank. Each rank keeps the deepest line seen, so the map holds the final
 * answer by the time `bestmove` arrives.
 */
const lines = new Map<number, Candidate & { depth: number }>()

const cache = new Map<string, { asked: number; result: Candidates }>()

/** One cache entry per position and depth, holding the richest answer asked for so far. */
function cacheKey(fen: string, depth: number): string {
  return `${fen}@${depth}`
}

function parseInfo(line: string): void {
  // an `info` line with no score - currmove, hashfull, nps - says nothing we want
  let cp: number | null = null

  const score = /score cp (-?\d+)/.exec(line)
  if (score) cp = Number(score[1])

  const mate = /score mate (-?\d+)/.exec(line)
  if (mate) cp = Number(mate[1]) > 0 ? MATE_SCORE : -MATE_SCORE

  if (cp === null) return

  const rank = Number(/\bmultipv\s+(\d+)/.exec(line)?.[1] ?? 1)
  const depth = Number(/\bdepth\s+(\d+)/.exec(line)?.[1] ?? 0)
  // the whole variation rather than its first move: a board shows the line, and the
  // first move alone is what it already has in `uci`
  const pv = /\bpv\s+(.+)$/.exec(line)?.[1].trim().split(/\s+/)

  const seen = lines.get(rank)
  if (seen && seen.depth > depth) return

  lines.set(rank, {
    rank,
    cp,
    uci: pv ? pv[0] : (seen?.uci ?? ''),
    line: pv ?? seen?.line,
    depth,
  })

  /*
   * One emit per depth rather than one per `info`. Rank 1 is the first line of a new
   * depth, so the snapshot that goes out carries the deeper best move beside the other
   * ranks as they stood — which is what a lichess-style panel shows anyway, and a
   * render per info line on a MultiPV search would be five a depth for nothing.
   */
  if (rank === 1 && running?.onProgress && !running.cancelled) running.onProgress(collect())
}

/** Everything the search has said so far, in the shape a caller reads. */
function collect(): Candidates {
  const found = [...lines.values()].sort((a, b) => a.rank - b.rank)
  const depth = found.reduce((deepest, entry) => Math.max(deepest, entry.depth), 0)
  return {
    depth,
    moves: found.map(({ rank, cp, uci, line }) => ({ rank, cp, uci, line })),
  }
}

function finishJob(line: string): void {
  if (!running) return

  const best = /^bestmove\s+(\S+)/.exec(line)
  const job = running
  running = null

  const { depth, moves } = collect()
  lines.clear()

  if (moves.length === 0) {
    job.reject(new Error('Engine returned no score'))
    pump()
    return
  }

  // the engine's own answer wins for the first line, since a pv can arrive truncated
  if (best?.[1]) moves[0] = { ...moves[0], uci: best[1] }

  const result: Candidates = { depth, moves }
  /*
   * A cancelled job stopped early, so its answer is shallower than it was asked for —
   * caching it under that depth would hand a depth-8 reading to everything that asks
   * for 21 from now on, which is the depth trap this app spends most of its care on.
   */
  if (!job.cancelled) {
    cache.set(cacheKey(job.fen, job.depth), { asked: job.count, result })
    job.resolve(result)
  } else {
    job.reject(new Error('Search called off'))
  }

  pump()
}

function handleMessage(event: MessageEvent<string>): void {
  const line = typeof event.data === 'string' ? event.data : String(event.data)

  if (line.startsWith('bestmove')) finishJob(line)
  else if (line.startsWith('info')) parseInfo(line)
}

function pump(): void {
  if (running || queue.length === 0 || !worker) return

  running = queue.shift() as Job
  // set every time rather than only on a change: one message, and no way for a previous
  // job's setting to leak into this one
  worker.postMessage(`setoption name MultiPV value ${running.count}`)
  /*
    A multi-line search starts from a cleared hash. The second pass turns small
    differences between candidates into a category, and a hash carrying the rest of the
    game moves those differences: the same position came back 5-of-5 cold and 2-of-5
    after the first pass had swept the game, which is a different verdict for the same
    move. Reproducibility is worth more here than the reuse, and each judged position is
    unrelated to the last anyway. A single-line search keeps the hash, where the answer is
    one number and the whole first pass depends on the speed.
  */
  if (running.count > 1) {
    worker.postMessage('ucinewgame')
    worker.postMessage('isready')
  }
  worker.postMessage(`position fen ${running.fen}`)
  worker.postMessage(`go depth ${running.depth}`)
}

function waitFor(instance: Worker, wanted: string, ms = 20_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      instance.removeEventListener('message', listener)
      reject(new Error(`Stockfish did not answer "${wanted}" in time`))
    }, ms)

    function listener(event: MessageEvent<string>) {
      const line = typeof event.data === 'string' ? event.data : String(event.data)
      if (line.trim() === wanted) {
        clearTimeout(timer)
        instance.removeEventListener('message', listener)
        resolve()
      }
    }

    instance.addEventListener('message', listener)
  })
}

export function initEngine(): Promise<void> {
  if (ready) return ready

  ready = (async () => {
    const instance = new Worker(WORKER_PATH)

    instance.onmessage = handleMessage
    instance.onerror = event => {
      const error = new Error(`Stockfish worker failed: ${event.message}`)
      running?.reject(error)
      running = null
      while (queue.length > 0) queue.shift()?.reject(error)
    }

    instance.postMessage('uci')
    await waitFor(instance, 'uciok')
    instance.postMessage('isready')
    await waitFor(instance, 'readyok')

    worker = instance
  })()

  return ready
}

/**
 * Which engine answers. The browser's is free and private; the server's exists for
 * phones, where the local one is slow and the tab gets suspended the moment you switch
 * app. It is remembered per device, since that is what the choice is really about.
 */
let mode: EngineMode = 'browser'
const modeListeners = new Set<() => void>()

/** Lets a control follow the choice without owning it — see `useSyncExternalStore`. */
export function subscribeEngineMode(listener: () => void): () => void {
  modeListeners.add(listener)
  return () => modeListeners.delete(listener)
}

export function setEngineMode(next: EngineMode): void {
  mode = next
  try {
    window.localStorage.setItem(MODE_KEY, next)
  } catch {
    // private window, or storage blocked: the choice just will not outlive the tab
  }
  if (next === 'server') terminateEngine()
  for (const listener of modeListeners) listener()
}

export function getEngineMode(): EngineMode {
  if (typeof window === 'undefined') return 'browser'

  try {
    const stored = window.localStorage.getItem(MODE_KEY)
    if (stored === 'server' || stored === 'browser') mode = stored
  } catch {
    // fall through to whatever is in memory
  }
  return mode
}

/** Asks `/api/engine`, which runs the same build with the same contract. */
async function searchOnServer(fen: string, depth: number, count: number): Promise<Candidates> {
  const token = await idToken()
  const response = await fetch('/api/engine', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ fen, depth, multipv: count }),
  })

  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error ?? `The engine service answered ${response.status}.`)
  }

  return (await response.json()) as Candidates
}

/**
 * Queued, so callers can request thousands of positions without coordinating, and
 * cached by position so the two engines share one answer for the same question.
 */
export async function analyzeLines(
  fen: string,
  depth: number,
  count = 1,
): Promise<Candidates> {
  return search(fen, depth, count).promise
}

/** A search in flight: what it will answer, and how to stop waiting for it. */
export interface Search {
  promise: Promise<Candidates>
  /** The position moved on. Nothing is cached and the promise rejects. */
  cancel: () => void
}

/**
 * The same search, as a handle rather than a promise — for a board that evaluates
 * whatever you are standing on.
 *
 * Stepping through a line would otherwise queue a search per position and wait out
 * every one of them, so a board five moves behind your finger is the ordinary case.
 * `cancel` takes a job out of the queue if it has not started and posts `stop` if it
 * has, which ends it on the next node rather than killing the worker — `terminateEngine`
 * rejects everything in flight, and the queue is shared with the analysis run.
 */
export function search(
  fen: string,
  depth: number,
  count = 1,
  onProgress?: (candidates: Candidates) => void,
): Search {
  const key = cacheKey(fen, depth)
  const cached = cache.get(key)
  // a search that asked for more lines also answers a request for fewer
  if (cached && cached.asked >= count) {
    return { promise: Promise.resolve(cached.result), cancel: () => {} }
  }

  if (getEngineMode() === 'server') {
    let dropped = false
    const promise = searchOnServer(fen, depth, count).then(result => {
      if (dropped) throw new Error('Search called off')
      cache.set(key, { asked: count, result })
      return result
    })
    return { promise, cancel: () => { dropped = true } }
  }

  const job: Job = {
    fen,
    depth,
    count,
    onProgress,
    resolve: () => {},
    reject: () => {},
  }
  const promise = initEngine().then(
    () =>
      new Promise<Candidates>((resolve, reject) => {
        job.resolve = resolve
        job.reject = reject
        if (job.cancelled) {
          reject(new Error('Search called off'))
          return
        }
        queue.push(job)
        pump()
      }),
  )

  return {
    promise,
    cancel: () => {
      if (job.cancelled) return
      job.cancelled = true
      const waiting = queue.indexOf(job)
      if (waiting >= 0) {
        queue.splice(waiting, 1)
        job.reject(new Error('Search called off'))
      } else if (running === job) {
        worker?.postMessage('stop')
      }
    },
  }
}

/** One position, one answer — what every caller but the second pass wants. */
export async function analyzePosition(fen: string, depth: number): Promise<Evaluation> {
  return bestOf(await analyzeLines(fen, depth))
}

/** Positions repeat heavily across games of the same opening, so this saves real time. */
export function cachedPositions(): number {
  return cache.size
}

export function terminateEngine(): void {
  const error = new Error('Analysis stopped')
  running?.reject(error)
  running = null
  while (queue.length > 0) queue.shift()?.reject(error)

  worker?.terminate()
  worker = null
  ready = null
  lines.clear()
}
