'use client'

import { useMemo, useRef, useState } from 'react'
import { useAnalysisQueue } from '@/components/AnalyseButton'
import { queueBusy } from '@/lib/analysis-queue'
import { terminateEngine } from '@/lib/engine'
import { saveVerdicts } from '@/lib/firestore'
import { judgeGame, pendingPlies, verdictTally } from '@/lib/verdict'
import type { GameRecord } from '@/types/chess'

/**
 * The second pass over a slice: what kind of mistake each marked move was.
 *
 * A game's marked moves are about three positions, so a slice is minutes rather than hours.
 * It skips what has been read, so stopping it loses nothing.
 */
export function useSecondPass(userId: string, games: GameRecord[], onJudged: (game: GameRecord) => void) {
  const [running, setRunning] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const stop = useRef({ stopped: false })
  /** The first pass and this one share one worker, so only one of them may be going. */
  const queue = useAnalysisQueue()
  const pending = useMemo(() => verdictTally(games).pending, [games])
  /** Positions the run would search, which is the number worth showing before it starts. */
  const toRead = useMemo(() => pending.reduce((count, game) => count + pendingPlies(game).length, 0), [pending])

  async function readAll() {
    stop.current = { stopped: false }
    setError(null)
    setRunning({ done: 0, total: toRead })

    let done = 0
    try {
      for (const game of pending) {
        if (stop.current.stopped) break

        const judged = await judgeGame(game, {
          signal: stop.current,
          onProgress: () => setRunning({ done: ++done, total: toRead }),
        })

        if (Object.keys(judged).length === 0) continue
        await saveVerdicts(userId, game.id, judged)
        onJudged({ ...game, verdicts: { ...(game.verdicts ?? {}), ...judged } })
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'That run failed.')
    } finally {
      // never while the queue still has a game going: that would reject its positions
      if (!queueBusy()) terminateEngine()
      setRunning(null)
    }
  }

  return {
    toRead,
    running,
    error,
    /** The engine is on the analysis queue, so this has to wait. */
    blocked: queue.active !== null,
    readAll,
    stop: () => {
      stop.current.stopped = true
    },
  }
}
