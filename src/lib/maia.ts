/**
 * Maia-3, a network trained to play the move a human of a given rating would play.
 *
 * Not an engine with the strength turned down: it does not search at all, so it errs the
 * way people do. That is what makes beating it from a position you once lost mean
 * something.
 */

import { ENGINE_DEPTH } from '@/lib/analysis'
import { analyzePosition } from '@/lib/engine'

/** Its whole range. The ratings are Lichess ones, which is what it was trained on. */
export const MAIA_MIN = 600
export const MAIA_MAX = 2600
export const MAIA_STEP = 100

export interface MaiaAsk {
  id: number
  fen: string
  /** Up to seven positions before it, oldest first: the model reads the last eight. */
  priorFens: string[]
  level: number
}

export type MaiaReply =
  | { type: 'progress'; share: number }
  | { type: 'ready' }
  | { type: 'move'; id: number; uci: string }
  | { type: 'failed'; id?: number; message: string }

export interface Maia {
  /** The move it plays, as UCI. */
  move: (ask: Omit<MaiaAsk, 'id'>) => Promise<string>
  close: () => void
}

/** Starts Maia. Resolves once it can play; the first time, that includes the download. */
export function startMaia(onProgress: (share: number) => void): {
  ready: Promise<void>
  maia: Maia
} {
  const worker = new Worker(new URL('./maia.worker.ts', import.meta.url), { type: 'module' })
  const waiting = new Map<number, { resolve: (uci: string) => void; reject: (e: Error) => void }>()
  let next = 0

  const ready = new Promise<void>((resolve, reject) => {
    const fail = (message: string) => {
      reject(new Error(message))
      for (const one of waiting.values()) one.reject(new Error(message))
      waiting.clear()
    }

    worker.onerror = event => fail(event.message || 'Maia could not start')
    worker.onmessage = ({ data }: MessageEvent<MaiaReply>) => {
      if (data.type === 'progress') onProgress(data.share)
      else if (data.type === 'ready') resolve()
      else if (data.type === 'failed' && data.id === undefined) fail(data.message)
      else {
        const one = waiting.get(data.id!)
        waiting.delete(data.id!)
        if (data.type === 'move') one?.resolve(data.uci)
        else one?.reject(new Error(data.message))
      }
    }
  })

  return {
    ready,
    maia: {
      move: ask =>
        new Promise((resolve, reject) => {
          const id = next++
          waiting.set(id, { resolve, reject })
          worker.postMessage({ ...ask, id } satisfies MaiaAsk)
        }),
      close: () => worker.terminate(),
    },
  }
}

/** Maia, started by the first move asked of her, for a run of positions that may never need her. */
export function lazyMaia(): Maia {
  let started: ReturnType<typeof startMaia> | null = null
  const close = () => {
    started?.maia.close()
    started = null
  }
  return {
    move: async ask => {
      const one = (started ??= startMaia(() => {}))
      try {
        await one.ready
      } catch (caught) {
        // let go of, so asking again fetches her again
        if (started === one) close()
        throw caught
      }
      return one.maia.move(ask)
    },
    close,
  }
}

/**
 * Stockfish behind Maia's face, for a position you want punished rather than played like
 * a person: full strength at `ENGINE_DEPTH`, the same search and cache every board uses.
 * Nothing to close — the engine is shared, and the analysis queue may be using it.
 */
export const stockfishBot: Maia = {
  move: ({ fen }) => analyzePosition(fen, ENGINE_DEPTH).then(reading => reading.bestMoveUci),
  close: () => {},
}
