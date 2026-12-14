import type { Color, GameResult, SyncedGame, TimeClass } from '@/types/chess'
import { ask, clocksFromPgn, movesFromPgn, type ProviderPage, type Span } from './shared'

/** Chess.com only exposes whole months, so one sync reads at most this many. */
const MAX_MONTHS = 12

const DAY = 24 * 60 * 60 * 1000

/** Chess.com has no classical bucket — a selection of only `classical` yields nothing here. */
const TIME_CLASS_BY_SELECTION: Partial<Record<TimeClass, string>> = {
  bullet: 'bullet',
  blitz: 'blitz',
  rapid: 'rapid',
  daily: 'daily',
}

const DRAW_RESULTS = new Set([
  'agreed',
  'repetition',
  'stalemate',
  'insufficient',
  '50move',
  'timevsinsufficient',
])

interface ChessComPlayer {
  username: string
  rating?: number
  result: string
}

interface ChessComGame {
  url: string
  pgn?: string
  time_control: string
  end_time: number
  uuid: string
  time_class: string
  rules: string
  white: ChessComPlayer
  black: ChessComPlayer
}

async function fetchJson<T>(url: string, notFound: string): Promise<T> {
  return (await ask('Chess.com', url, 'application/json', notFound)).json() as Promise<T>
}

function resultFor(result: string): GameResult {
  if (result === 'win') return 'win'
  return DRAW_RESULTS.has(result) ? 'draw' : 'loss'
}

function headerValue(pgn: string, tag: string): string | null {
  const marker = `[${tag} "`
  const start = pgn.indexOf(marker)
  if (start === -1) return null

  const from = start + marker.length
  const end = pgn.indexOf('"', from)
  return end > from ? pgn.slice(from, end) : null
}

/** "https://www.chess.com/openings/Caro-Kann-Defense-Tartakower" -> "Caro Kann Defense Tartakower" */
function openingFromEcoUrl(pgn: string): string | null {
  const url = headerValue(pgn, 'ECOUrl')
  if (!url) return null
  const slug = url.split('/').pop()
  return slug ? decodeURIComponent(slug).replace(/-/g, ' ') : null
}

function normalize(game: ChessComGame, username: string): SyncedGame | null {
  const lower = username.toLowerCase()
  const color: Color | null =
    game.white.username.toLowerCase() === lower
      ? 'white'
      : game.black.username.toLowerCase() === lower
        ? 'black'
        : null

  if (!color) return null

  const me = color === 'white' ? game.white : game.black
  const opponent = color === 'white' ? game.black : game.white
  const pgn = game.pgn ?? ''

  return {
    source: 'chesscom',
    sourceId: game.uuid,
    url: game.url,
    playedAt: game.end_time * 1000,
    timeClass: game.time_class as TimeClass,
    timeControl: game.time_control,
    color,
    result: resultFor(me.result),
    termination: me.result === 'win' ? opponent.result : me.result,
    opponent: opponent.username,
    // the public archive carries no bot marker, and chess.com bots are ordinary accounts
    opponentIsBot: false,
    opponentRating: opponent.rating ?? null,
    userRating: me.rating ?? null,
    eco: headerValue(pgn, 'ECO'),
    openingName: openingFromEcoUrl(pgn),
    moves: movesFromPgn(pgn),
    clocks: clocksFromPgn(pgn),
  }
}

/** When the month of an archive url (`…/games/2026/12`) starts and ends, a day wide of it. */
function monthOf(url: string): { start: number; end: number } {
  const [year, month] = url.split('/').slice(-2).map(Number)
  return { start: Date.UTC(year, month - 1) - DAY, end: Date.UTC(year, month) + DAY }
}

export async function fetchChessComGames(
  username: string,
  timeClasses: TimeClass[],
  span: Span,
  max: number,
): Promise<ProviderPage> {
  const wanted = new Set(
    timeClasses.map(tc => TIME_CLASS_BY_SELECTION[tc]).filter((tc): tc is string => Boolean(tc)),
  )
  if (wanted.size === 0) {
    return { games: [], warnings: ['Chess.com has no classical games.'], reached: null }
  }

  const { archives } = await fetchJson<{ archives: string[] }>(
    `https://api.chess.com/pub/player/${encodeURIComponent(username.toLowerCase())}/games/archives`,
    `No Chess.com player named "${username}".`,
  )

  // listed and filled oldest first, which is the order for `after` and reversed for `before`
  const forward = 'after' in span
  const inOrder = <T>(list: T[]) => (forward ? list : [...list].reverse())
  const inSpan = (from: number, to: number) => ('after' in span ? to >= span.after : from <= span.before)

  const months = inOrder(archives.filter(url => inSpan(monthOf(url).start, monthOf(url).end)))
  const games: SyncedGame[] = []

  for (const url of months.slice(0, MAX_MONTHS)) {
    const month = await fetchJson<{ games: ChessComGame[] }>(url, 'Archive not found.')

    for (const game of inOrder(month.games ?? [])) {
      const playedAt = game.end_time * 1000
      if (game.rules !== 'chess' || !wanted.has(game.time_class) || !inSpan(playedAt, playedAt)) continue

      const normalized = normalize(game, username)
      if (normalized) games.push(normalized)
      if (games.length >= max) return { games, warnings: [], reached: playedAt }
    }
  }

  if (months.length <= MAX_MONTHS) return { games, warnings: [], reached: null }
  // the next sync starts at the first month this one did not read
  const next = monthOf(months[MAX_MONTHS])
  return { games, warnings: [], reached: forward ? next.start : next.end }
}
