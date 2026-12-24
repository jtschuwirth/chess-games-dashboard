import { getPlayer, savePlayerGames } from './firestore'
import { ProviderError } from './providers/shared'
import { fetchGames, type SyncMode } from './sync'
import { secondsLeft, startWait } from './wait'
import { SOURCE_LABEL, TIME_CLASSES, type PlayerRecord, type TimeClass } from '@/types/chess'

/** The most games one press brings in from one account. */
export const PLAYER_GAMES = 500

/** Set when a site asks us to slow down; a fetch is otherwise never held back. */
export const PLAYER_WAIT = 'players'

/** What to ask for by default: what they were asked for last time, or the slower games. */
export function classesOf(player: PlayerRecord): TimeClass[] {
  const asked = TIME_CLASSES.filter(one => Object.keys(player.reach ?? {}).some(key => key.endsWith(`:${one}`)))
  return asked.length > 0 ? asked : ['blitz', 'rapid', 'classical']
}

export interface Fetched {
  player: PlayerRecord
  added: number
  notes: string[]
  problems: string[]
}

let running = false

/**
 * Brings in games from each of a player's accounts, one request at a time and each account
 * saved before the next is asked, so one failing keeps the others.
 */
export async function fetchPlayer(
  userId: string,
  known: PlayerRecord,
  classes: TimeClass[],
  mode: SyncMode,
): Promise<Fetched> {
  // two at once would each write the stored games without the other's
  if (running) return { player: known, added: 0, notes: [], problems: ['Another fetch is still going.'] }
  running = true
  try {
    return await readAccounts(userId, known, classes, mode)
  } catch (caught) {
    return { player: known, added: 0, notes: [], problems: [caught instanceof Error ? caught.message : 'Could not read them.'] }
  } finally {
    running = false
  }
}

async function readAccounts(userId: string, known: PlayerRecord, classes: TimeClass[], mode: SyncMode): Promise<Fetched> {
  // another device may have fetched since this page read them
  const start = await getPlayer(userId, known.id)
  if (!start) throw new Error('They have been deleted.')
  let player = start
  const notes: string[] = []
  const problems: string[] = []
  for (const { source, username } of start.accounts) {
    if (secondsLeft(PLAYER_WAIT) > 0) break
    try {
      const found = await fetchGames(source, username, classes, mode, player.reach, [], undefined, PLAYER_GAMES)
      player = await savePlayerGames(
        userId,
        player,
        found.games.map(game => ({ ...game, by: username })),
        found.reach,
      )
      notes.push(...found.warnings)
      if (found.more) notes.push(`${SOURCE_LABEL[source]}: there are more. Press again to carry on.`)
    } catch (caught) {
      problems.push(caught instanceof Error ? caught.message : `${SOURCE_LABEL[source]}: could not get the games.`)
      if (caught instanceof ProviderError && caught.status === 429) startWait(PLAYER_WAIT, 10 * 60)
    }
  }
  return { player, added: (player.games?.count ?? 0) - (start.games?.count ?? 0), notes, problems }
}
