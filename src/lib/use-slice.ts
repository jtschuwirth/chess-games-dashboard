'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { errorText } from '@/components/PageShell'
import { onAnalysed, withAnalysed } from '@/lib/analysis-queue'
import { timeControlsIn } from '@/lib/clocks'
import {
  ALL_OPENINGS,
  UNCLASSIFIED_OPENING,
  patchFilters,
  readFilters,
  writeFilters,
  type Filters,
} from '@/lib/dashboard-filters'
import { getGames, getOpenings } from '@/lib/firestore'
import { backTarget, readFrom, rememberSlice } from '@/lib/nav'
import { buildOpeningTree, findPath, flattenTree, openingRoute, routeSteps } from '@/lib/opening'
import { ratingChanges } from '@/lib/rating-change'
import { arrivalCounts, positionKeyMap, scopeGames } from '@/lib/scope'
import { useSyncCount } from '@/lib/synced'
import { useVocabulary } from '@/lib/use-vocabulary'
import type { GameRecord, OpeningLine } from '@/types/chess'

/**
 * The slice of your games a page is about: the filters, kept in the address, and the games
 * they leave. The dashboard, the games list and the mistakes page read the same query
 * string through this, so a link between them carries the slice.
 *
 * `address` is for a page that changes its own part without a navigation, where the router
 * has not caught up with the address yet.
 */
export function useSlice(userId: string, extra: Record<string, string> = {}, address?: URLSearchParams) {
  const router = useSearchParams()
  const searchParams = address ?? router
  const [filters, setFilters] = useState<Filters>(() => readFilters(searchParams))
  const [from] = useState(() => readFrom(searchParams.get('from')))
  const [games, setGames] = useState<GameRecord[] | null>(null)
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [error, setError] = useState<string | null>(null)
  const openingTags = useVocabulary(userId, 'openings')
  const synced = useSyncCount()

  const patch = useCallback(
    (changes: Partial<Filters>) => setFilters(previous => patchFilters(previous, changes)),
    [],
  )

  const load = useCallback(
    () =>
      Promise.all([getGames(userId), getOpenings(userId)])
        .then(([loadedGames, loadedOpenings]) => {
          setGames(loadedGames)
          setOpenings(loadedOpenings)
          setError(null)
        })
        .catch(caught => setError(errorText(caught, 'Could not load your games from Firestore.'))),
    [userId],
  )
  useEffect(() => {
    load()
  }, [load, synced])

  // a game the queue finishes lands in the list without a reload
  useEffect(
    () =>
      onAnalysed(result => setGames(previous => previous?.map(game => withAnalysed(game, result)) ?? null)),
    [],
  )

  const search = useMemo(() => writeFilters(filters), [filters])
  /** The filters and whatever the page keeps beside them. */
  const extras = new URLSearchParams({ ...extra, ...(from && { from }) }).toString()
  const query = [search.replace(/^\?/, ''), extras].filter(Boolean).join('&')
  useEffect(() => {
    window.history.replaceState(null, '', window.location.pathname + (query ? `?${query}` : ''))
  }, [query])
  useEffect(() => {
    // one game picked for Practice is not a filter to carry to the other pages
    rememberSlice(window.location.pathname, writeFilters({ ...filters, game: null }), extras)
  }, [filters, extras])

  const tree = useMemo(() => buildOpeningTree(openings), [openings])
  const allNodes = useMemo(() => flattenTree(tree), [tree])
  const positionKeys = useMemo(() => positionKeyMap(games ?? []), [games])
  const availableControls = useMemo(() => timeControlsIn(games ?? []), [games])
  const { opening } = filters
  const path = useMemo(
    () => (opening === ALL_OPENINGS || opening === UNCLASSIFIED_OPENING ? [] : findPath(tree, opening)),
    [tree, opening],
  )
  const scoped = useMemo(
    () => scopeGames(games ?? [], tree, positionKeys, filters),
    [games, tree, positionKeys, filters],
  )
  const arrivals = useMemo(
    () => arrivalCounts(games ?? [], tree, positionKeys, filters),
    [games, tree, positionKeys, filters],
  )
  /** Over all the games: a derived change needs the game before it, often outside the slice. */
  const changes = useMemo(() => ratingChanges(games ?? []), [games])
  const routeOf = useCallback(
    (game: GameRecord) => routeSteps(openingRoute(tree, game, positionKeys.get(game.id) ?? new Map())),
    [tree, positionKeys],
  )

  return {
    games,
    setGames,
    openings,
    error,
    reload: load,
    filters,
    patch,
    search,
    query,
    /** The page that linked here, with this slice; absent when nothing did. */
    crumb: from ? backTarget(from, { href: '/dashboard', label: 'Dashboard' }, search) : undefined,
    tree,
    path,
    positionKeys,
    scoped,
    changes,
    routeOf,
    openingTags,
    /** What the filter bar is drawn from. */
    bar: {
      filters,
      setFilters,
      patch,
      games: games ?? [],
      scoped,
      allNodes,
      openings,
      openingTags,
      availableControls,
      arrivals,
    },
  }
}
