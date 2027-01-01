'use client'

import { useEffect, useMemo, useState } from 'react'
import { getRepertoire } from './firestore'
import { readGame, type BookReading, type Repertoire } from './repertoire'
import type { PositionKeys } from './scope'
import type { GameRecord } from '@/types/chess'

/**
 * Both repertoires, for a page that only reads them. Null until read, and where the read
 * fails, which `onFail` is told of: pass a state setter, since it has to keep its identity.
 */
export function useRepertoire(userId: string, onFail?: (caught: unknown) => void): Repertoire | null {
  const [repertoire, setRepertoire] = useState<Repertoire | null>(null)
  useEffect(() => {
    let live = true
    const show = (found: Repertoire) => live && setRepertoire(found)
    getRepertoire(userId, { onFresh: show }).then(show).catch(caught => live && onFail?.(caught))
    return () => {
      live = false
    }
  }, [userId, onFail])
  return repertoire
}

/** How each game went against the repertoire for its colour, by id. One that never entered it is not there. */
export function useBookReadings(
  repertoire: Repertoire | null,
  games: GameRecord[] | null,
  positionKeys: PositionKeys,
): Map<string, BookReading> {
  return useMemo(() => {
    const readings = new Map<string, BookReading>()
    for (const game of games ?? []) {
      const book = repertoire?.[game.color]
      // asked before the positions, which is what replays the game
      if (!book || Object.keys(book).length === 0 || game.opponentIsBot) continue
      const reading = readGame(book, game, positionKeys.get(game.id) ?? new Map())
      if (reading) readings.set(game.id, reading)
    }
    return readings
  }, [repertoire, games, positionKeys])
}
