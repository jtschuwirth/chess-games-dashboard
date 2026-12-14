import { Chess } from 'chess.js'
import type { SyncedGame } from '@/types/chess'

/** Which games to ask for: oldest first from a moment on, or newest first back from one. */
export type Span = { after: number } | { before: number }

export interface ProviderPage {
  games: SyncedGame[]
  warnings: string[]
  /** Where it stopped with more still to come, or null when the span is covered. */
  reached: number | null
}

/**
 * A provider's answer, or an error worth showing.
 *
 * Asked from the browser, so each person is their own caller to the two sites rather than
 * everyone sharing this deployment's address. No header of ours goes on it: a custom one
 * makes the browser ask permission first, and the sites refuse.
 */
export async function ask(site: string, url: string, accept: string, notFound: string): Promise<Response> {
  let response: Response
  try {
    response = await fetch(url, { headers: { Accept: accept } })
  } catch {
    throw new ProviderError(`Could not reach ${site}. Check your connection, then try again in a few minutes.`)
  }
  if (response.status === 404) throw new ProviderError(notFound, 404)
  if (response.status === 429) throw new ProviderError(`${site} is asking us to slow down.`, 429)
  if (!response.ok) throw new ProviderError(`${site} returned ${response.status}.`)
  return response
}

/** An error whose message is safe to show the user, with the status to return. */
export class ProviderError extends Error {
  status: number
  constructor(message: string, status = 502) {
    super(message)
    this.status = status
  }
}

export function parseUsername(raw: string | null): string {
  const username = (raw ?? '').trim()
  if (!/^[\w-]{1,40}$/.test(username)) {
    throw new ProviderError('Provide a valid username.', 400)
  }
  return username
}

/**
 * A PGN as chess.js will read it. A lichess study writes two comments back to back — what
 * you typed, then the arrows — and chess.js refuses the second; a hand-entered draw can
 * end `0.5-0.5`. Both are merged or rewritten here rather than costing the whole game.
 */
export function readablePgn(pgn: string): string {
  return pgn
    .trim()
    .replace(/\}\s*\{/g, ' ')
    .replace(/(^|\s)(?:0\.5-0\.5|½-½)(?=\s*$)/, '$11/2-1/2')
}

/** SAN move list from a PGN. Returns [] rather than throwing so one odd game can't fail a sync. */
export function movesFromPgn(pgn: string): string[] {
  const chess = new Chess()
  try {
    chess.loadPgn(readablePgn(pgn))
  } catch {
    return []
  }
  return chess.history()
}

const CLOCK_COMMENT = /\{\[%clk\s+([0-9]+):([0-9]{2}):([0-9]{2}(?:\.[0-9]+)?)\]\}/g

/**
 * Seconds left after each ply, read from the `{[%clk h:mm:ss]}` comments chess.com puts
 * on every move. They appear in move order, so the nth match belongs to the nth ply.
 * Returns null when the PGN carries none, which is the case for daily games.
 */
export function clocksFromPgn(pgn: string): number[] | null {
  const seconds: number[] = []

  for (const match of pgn.matchAll(CLOCK_COMMENT)) {
    seconds.push(Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]))
  }

  return seconds.length > 0 ? seconds : null
}
