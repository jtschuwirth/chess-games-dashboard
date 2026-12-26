'use client'

import { useSyncExternalStore } from 'react'
import Button from '@/components/Button'
import { Spinner } from '@/components/PageShell'
import { ENGINE_DEPTH } from '@/lib/analysis'
import {
  IDLE_QUEUE,
  enqueue,
  queueSnapshot,
  stop,
  subscribeQueue,
  type QueueState,
} from '@/lib/analysis-queue'
import type { GameRecord } from '@/types/chess'

/**
 * What the analysis queue is doing, for anything that needs to follow it.
 *
 * The queue is a module rather than a page's state — the run outlives the list it was
 * started from — which makes it the external-store case, the same as the engine mode
 * toggle and the folded panels. The snapshot is one object replaced on every change, so
 * it is stable between changes and `useSyncExternalStore` settles.
 */
export function useAnalysisQueue(): QueueState {
  return useSyncExternalStore(subscribeQueue, queueSnapshot, () => IDLE_QUEUE)
}

/** Where this game stands with the queue, which is what the control has to say. */
export type QueuePlace =
  | { kind: 'idle' }
  | { kind: 'running'; reading: boolean; done: number; total: number; elapsedMs: number }
  /** How many games will be analysed before this one. */
  | { kind: 'waiting'; ahead: number }

export function placeOf(queue: QueueState, gameId: string): QueuePlace {
  if (queue.active?.gameId === gameId) {
    return {
      kind: 'running',
      reading: queue.active.reading,
      done: queue.active.done,
      total: queue.active.total,
      elapsedMs: queue.active.elapsedMs,
    }
  }

  const at = queue.waiting.indexOf(gameId)
  if (at !== -1) return { kind: 'waiting', ahead: at + 1 }

  return { kind: 'idle' }
}

/**
 * Analyse this game, both passes, from wherever it is listed.
 *
 * The analysis used to be reachable only from a game's own page, one game at a time,
 * which is right for a game you are about to read and wrong for the twenty you just
 * synced. Pressing it here is pressing the same button: the same depth, the same code,
 * written back to the same place.
 *
 * Pressing it while one is running queues the game rather than starting it, because
 * there is one engine and two runs against it would fight over the worker. The control
 * then says where in the line the game is, and pressing it again takes it back out.
 */
export default function AnalyseButton({
  userId,
  game,
  className = '',
}: {
  userId: string
  game: GameRecord
  className?: string
}) {
  const queue = useAnalysisQueue()
  const place = placeOf(queue, game.id)
  const failed = queue.failed[game.id]

  if (place.kind === 'running') {
    return (
      <Button
        kind="default"
        onClick={() => stop(game.id)}
        title="Stop analysing this game. The rest of the queue carries on"
        aria-label={`Being analysed now: ${place.done} of ${place.total} ${place.reading ? 'mistakes read' : 'positions'}. Press to stop.`}
        className={`text-engine! ${className}`}
      >
        <Spinner size="w-3 h-3" />
        {place.reading ? 'Mistakes, ' : ''}
        {place.done} of {place.total}
      </Button>
    )
  }

  if (place.kind === 'waiting') {
    return (
      <Button
        kind="default"
        onClick={() => stop(game.id)}
        title={`${place.ahead} game${place.ahead === 1 ? '' : 's'} to go first. Press to take this one out of the queue`}
        className={`text-engine! ${className}`}
      >
        Queued, {place.ahead} ahead
      </Button>
    )
  }

  return (
    <Button
      kind={failed ? 'danger' : 'default'}
      onClick={() => enqueue(userId, game)}
      title={failed ? `${failed} Press to try again.` : `The engine has not looked at this game. Analyses it at depth ${ENGINE_DEPTH}`}
      className={className}
    >
      {failed ? 'Failed, try again' : 'Analyse'}
    </Button>
  )
}
