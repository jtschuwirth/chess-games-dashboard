'use client'

import { useEffect, useRef, useState } from 'react'
import { ENGINE_DEPTH, classifyMove } from '@/lib/analysis'
import { analyzePosition } from '@/lib/engine'
import { fromMover } from '@/lib/review'
import type { Verdict } from '@/components/ProposedMoves'

/** One ply to read: the positions either side of it, and whether it is yours to grade. */
export interface LineCheck {
  key: string
  fenBefore: string
  fenAfter: string
  yours: boolean
}

const CHECK_DELAY = 700

/**
 * The engine's reading of every ply handed to it, keyed by `verdictKey`.
 *
 * Judged by the rule that judged the move played: the position before and the one the
 * ply leads to, at one depth so the two numbers compare, then classified — a move of
 * theirs is read and not graded. Debounced, since the list changes on every keystroke,
 * and each key is asked once; the engine caches positions by FEN on top of that. Shared
 * by the game view's review and the write-up form, so the two read lines alike.
 */
export function useLineVerdicts(checks: LineCheck[]): Record<string, Verdict> {
  const [verdicts, setVerdicts] = useState<Record<string, Verdict>>({})
  const requested = useRef(new Set<string>())

  useEffect(() => {
    const pending = checks.filter(entry => !requested.current.has(entry.key))
    if (pending.length === 0) return

    let cancelled = false
    const timer = setTimeout(async () => {
      for (const entry of pending) {
        if (cancelled) return
        requested.current.add(entry.key)

        try {
          const before = await analyzePosition(entry.fenBefore, ENGINE_DEPTH)
          const after = await analyzePosition(entry.fenAfter, ENGINE_DEPTH)
          // superseded by a later keystroke: hand the move back so the next run takes it,
          // or it sits on "checking…" forever having been marked as already requested
          if (cancelled) {
            requested.current.delete(entry.key)
            return
          }

          // both readings come back in the mover's frame; everything downstream wants yours
          const cpBefore = fromMover(before.cp, entry.yours)
          // scored for whoever is to move after the ply, which is the other player
          const cpAfter = fromMover(-after.cp, entry.yours)

          setVerdicts(prev => ({
            ...prev,
            [entry.key]: {
              cpBefore,
              cpAfter,
              tag: entry.yours ? classifyMove(cpBefore, cpAfter, false) : null,
            },
          }))
        } catch {
          if (cancelled) {
            requested.current.delete(entry.key)
            return
          }
          // recorded rather than retried: a failing engine must not be asked again
          setVerdicts(prev => ({ ...prev, [entry.key]: 'failed' }))
        }
      }
    }, CHECK_DELAY)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [checks])

  return verdicts
}
