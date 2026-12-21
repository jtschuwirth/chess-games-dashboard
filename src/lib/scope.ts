import { ALL_OPENINGS, UNCLASSIFIED_OPENING, type Arrival, type Filters } from './dashboard-filters'
import { matchesCriteria } from './game-filters'
import {
  arrivedPlayed,
  openingTagNodes,
  findPath,
  gameMatchesNode,
  gamePositionKeys,
  openingRoute,
  playedAfter,
  type GameKeys,
  type OpeningNode,
} from './opening'
import type { GameRecord } from '@/types/chess'

/**
 * Each game's replay, kept for the life of the tab, so every page that counts games
 * after the first reads it instead of replaying the collection. A game's moves almost never change, so the first page pays and the rest read this; the
 * moves are part of the key, so a game whose moves were corrected is replayed again.
 */
const replays = new Map<string, { moves: string; keys: GameKeys }>()

/** Looks up the positions a game passed through, by game id. */
export interface PositionKeys {
  get(id: string): GameKeys | undefined
}

/**
 * Every position each game passed through. A game is replayed when it is first asked for
 * and not before, so a page that only lists all games replays none of them.
 */
export function positionKeyMap(games: GameRecord[]): PositionKeys {
  const byId = new Map(games.map(game => [game.id, game] as const))
  const asked = new Map<string, GameKeys>()
  return {
    get(id) {
      const known = asked.get(id)
      if (known) return known
      const game = byId.get(id)
      if (!game) return undefined
      const moves = game.moves.join(' ')
      let hit = replays.get(id)
      if (!hit || hit.moves !== moves) {
        hit = { moves, keys: gamePositionKeys(game.moves) }
        replays.set(id, hit)
      }
      asked.set(id, hit.keys)
      return hit.keys
    },
  }
}

/**
 * The opening half of the scope rule: all games, one saved line and everything under
 * it, or the games that reached none of the saved lines.
 */
export function matchesOpening(
  game: GameRecord,
  keys: GameKeys,
  tree: OpeningNode[],
  opening: string,
  arrival: Arrival | null = null,
  then: string[] = [],
): boolean {
  if (opening === ALL_OPENINGS) return true
  if (opening === UNCLASSIFIED_OPENING) {
    // past move one nothing is saved to go on into, so the walk is just the moves
    return (
      playedAfter(game, keys, null, then) !== null &&
      !tree.some(node => gameMatchesNode(game, keys, node))
    )
  }

  const path = findPath(tree, opening)
  if (path.length === 0) return true // a line that has since been deleted filters nothing

  const node = path[path.length - 1]
  if (!gameMatchesNode(game, keys, node)) return false
  if (then.length > 0) {
    if (playedAfter(game, keys, node.opening, then) === null) return false
    // a game that went on into a saved line is in that line's row, not the move's
    const from = playedAfter(game, keys, node.opening, [])!
    if (openingRoute(tree, game, keys).some(entry => entry.ply > from)) return false
  }
  if (!arrival) return true

  /*
    Asked of the whole subtree rather than of the one line, because that is what the
    slice is: a game that played the Caro-Kann and transposed into the Panov played its
    way into the Caro-Kann, and only transposed into the Panov. Filtering on either one
    should answer about the thing you picked.
  */
  const played = arrivedPlayed(openingRoute(tree, game, keys), node)
  return arrival === 'played' ? played : !played
}

/**
 * The dashboard's full selection — `matchesCriteria` plus the opening — so the game
 * view can walk the same slice the dashboard showed, in the same order.
 */
export function scopeGames(
  games: GameRecord[],
  tree: OpeningNode[],
  keys: PositionKeys,
  filters: Filters,
  now: Date = new Date(),
): GameRecord[] {
  const tagged = filters.openingTags.length > 0 ? openingTagNodes(tree, filters.openingTags) : null
  return games.filter(
    game =>
      (!filters.game || game.id === filters.game) &&
      matchesCriteria(game, filters, now) &&
      // each line carrying a picked tag, with its sub-variations
      (!tagged || tagged.some(node => gameMatchesNode(game, keys.get(game.id) ?? new Map(), node))) &&
      // checked here as well, because asking for a game's keys is what replays it
      (filters.opening === ALL_OPENINGS ||
        matchesOpening(
          game,
          keys.get(game.id) ?? new Map(),
          tree,
          filters.opening,
          filters.arrival,
          filters.then,
        )),
  )
}

/**
 * The split behind the Arrival chips: how many of the slice played their way into the
 * picked line and how many came from somewhere else.
 *
 * Counted with every other filter in force but not this row's own — the rule the whole
 * filter panel follows, and the one that stops a chip claiming a number it would not
 * deliver. Null when no particular line is picked, which is also when the row is hidden.
 */
export function arrivalCounts(
  games: GameRecord[],
  tree: OpeningNode[],
  keys: PositionKeys,
  filters: Filters,
  now: Date = new Date(),
): { played: number; transposed: number } | null {
  if (filters.opening === ALL_OPENINGS || filters.opening === UNCLASSIFIED_OPENING) return null

  const path = findPath(tree, filters.opening)
  if (path.length === 0) return null
  const node = path[path.length - 1]

  let played = 0
  let transposed = 0

  for (const game of scopeGames(games, tree, keys, { ...filters, arrival: null }, now)) {
    const route = openingRoute(tree, game, keys.get(game.id) ?? new Map())
    if (arrivedPlayed(route, node)) played++
    else transposed++
  }

  return { played, transposed }
}
