import { fetchChessComGames } from './providers/chesscom'
import { fetchLichessGames } from './providers/lichess'
import { parseUsername } from './providers/shared'
import type { Span } from './providers/shared'
import type { GameRecord, ProviderSource, SyncReach, SyncedGame, TimeClass } from '@/types/chess'

/** The most games one sync brings in from one site, and one paste. */
export const MAX_GAMES = 200

/** `new` carries on from the last sync, `older` goes further back than the first one did. */
export type SyncMode = 'new' | 'older'

const DAY = 24 * 60 * 60 * 1000

/**
 * How far behind the last sync the next one starts. Chess.com publishes a game up to a day
 * late, and lichess dates one by when it started, which for correspondence is weeks before
 * it can be fetched. Games read twice cost nothing, since only changed ones are written.
 */
const overlap = (timeClass: TimeClass) => (timeClass === 'daily' ? 60 * DAY : 2 * DAY)

const reachKey = (source: ProviderSource, username: string, timeClass: TimeClass) =>
  `${source}:${username.toLowerCase()}:${timeClass}`

/**
 * The stretch already synced, for one site and class, or null when there is none.
 *
 * An account that synced before this was recorded has it read off the games it holds. Only
 * while the site has no record at all: after a change of username the stored games are the
 * old account's, and starting from them would skip the new one's.
 */
export function reachOf(
  source: ProviderSource,
  username: string,
  timeClass: TimeClass,
  stored: SyncReach | undefined,
  games: GameRecord[],
): { since: number; until: number } | null {
  const recorded = stored?.[reachKey(source, username, timeClass)]
  if (recorded) return recorded
  if (Object.keys(stored ?? {}).some(key => key.startsWith(`${source}:`))) return null

  const played = games
    .filter(game => game.source === source && game.timeClass === timeClass)
    .map(game => game.playedAt)
  if (played.length === 0) return null
  return {
    since: played.reduce((a, b) => Math.max(a, b)) - overlap(timeClass),
    until: played.reduce((a, b) => Math.min(a, b)),
  }
}

const FETCH = { chesscom: fetchChessComGames, lichess: fetchLichessGames }

export interface SyncResult {
  games: SyncedGame[]
  /** The stretches this sync covered, to be stored once its games are. */
  reach: SyncReach
  warnings: string[]
  /** It stopped at the cap, so another sync has more to bring in. */
  more: boolean
}

/**
 * One site's games, asked for from the browser and one request at a time.
 *
 * New games are read oldest first from where the last sync got to, so a sync that stops at
 * the cap leaves no hole: the next one starts where it stopped.
 */
export async function fetchGames(
  source: ProviderSource,
  username: string,
  timeClasses: TimeClass[],
  mode: SyncMode,
  stored: SyncReach | undefined,
  games: GameRecord[],
  fetchSpan = FETCH[source],
  max = MAX_GAMES,
): Promise<SyncResult> {
  const player = parseUsername(username)
  const now = Date.now()

  // classes that start from the same place are one request
  const steps = new Map<string, { span: Span; classes: TimeClass[]; first: boolean }>()
  for (const timeClass of timeClasses) {
    const reach = reachOf(source, player, timeClass, stored, games)
    // 0 is the start of the account: there is nothing older
    if (mode === 'older' && reach?.until === 0) continue
    const span: Span = !reach ? { before: now } : mode === 'new' ? { after: reach.since } : { before: reach.until }
    const key = JSON.stringify([span, !reach])
    const step = steps.get(key) ?? { span, classes: [], first: !reach }
    step.classes.push(timeClass)
    steps.set(key, step)
  }

  const result: SyncResult = { games: [], reach: {}, warnings: [], more: false }
  for (const { span, classes, first } of steps.values()) {
    const room = max - result.games.length
    if (room <= 0) {
      result.more = true
      break
    }

    const page = await fetchSpan(player, classes, span, room)
    result.games.push(...page.games)
    result.warnings.push(...page.warnings)
    if (page.reached !== null && !first) result.more = true

    for (const timeClass of classes) {
      const before = reachOf(source, player, timeClass, stored, games)
      const caughtUp = now - overlap(timeClass)
      result.reach[reachKey(source, player, timeClass)] = {
        since: 'after' in span ? (page.reached ?? caughtUp) : (before?.since ?? caughtUp),
        until: 'before' in span ? (page.reached ?? 0) : (before?.until ?? 0),
      }
    }
  }
  return result
}
