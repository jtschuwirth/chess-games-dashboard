'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { errorText } from '@/components/PageShell'
import { getGames, getModelGames, getOpenings, getPlayerGames, getPlayers } from './firestore'
import { buildOpeningTree } from './opening'
import { gamesOf, type FetchedGame, type PlayerGame } from './players'
import type { GameRecord, ModelGame, OpeningLine, PlayerRecord } from '@/types/chess'

/** The players, and what their games are matched with: your games, model games and lines. */
export function usePlayers(userId: string) {
  const [players, setPlayers] = useState<PlayerRecord[] | null>(null)
  const [mine, setMine] = useState<GameRecord[] | null>(null)
  const [models, setModels] = useState<ModelGame[] | null>(null)
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    () =>
      Promise.all([
        getPlayers(userId, { onFresh: setPlayers }).then(setPlayers),
        getGames(userId).then(setMine),
        getModelGames(userId, { onFresh: setModels }).then(setModels),
        getOpenings(userId).then(setOpenings),
      ])
        .then(() => setError(null))
        .catch(caught => setError(errorText(caught, 'Could not load your players.'))),
    [userId],
  )
  useEffect(() => {
    load()
  }, [load])

  const tree = useMemo(() => buildOpeningTree(openings), [openings])
  /** One player as a fetch or the form left them. */
  const replace = useCallback(
    (player: PlayerRecord) =>
      setPlayers(all => (all ?? []).map(other => (other.id === player.id ? player : other))),
    [],
  )
  return { players, setPlayers, replace, mine, models, tree, error, load }
}

/** Everything known of how these players play, or null until it has been read. */
export function usePlayerGames(
  userId: string,
  players: PlayerRecord[],
  mine: GameRecord[] | null,
  models: ModelGame[] | null,
): { games: PlayerGame[] | null; error: string | null } {
  const [read, setRead] = useState<{ key: string; byId: Map<string, FetchedGame[]>; error: string | null } | null>(null)
  // what was fetched changes only with these; a renamed player is not a new read
  const key = players.map(player => `${player.id}:${player.games?.at ?? 0}`).join()

  useEffect(() => {
    let live = true
    Promise.all(players.map(async player => [player.id, await getPlayerGames(userId, player)] as const))
      .then(found => live && setRead({ key, byId: new Map(found), error: null }))
      .catch(caught => live && setRead({ key, byId: new Map(), error: errorText(caught, 'Could not read their games.') }))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the players
  }, [userId, key])

  const games = useMemo(
    () =>
      read && read.key === key && !read.error && mine && models
        ? players.flatMap(player => gamesOf(player, read.byId.get(player.id) ?? [], mine, models))
        : null,
    [read, key, players, mine, models],
  )
  return { games, error: read?.key === key ? read.error : null }
}
