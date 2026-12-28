import { Chess } from 'chess.js'
import { clocksFromPgn, movesFromPgn, readablePgn } from './providers/shared'
import { formatTimeControl, parseControlInput, timeControlKey } from './clocks'
import { formatDelta, parseDeltaInput } from './rating-change'
import { ratingListOf } from './ratings'
import type { Color, GameRecord, GameResult, SyncedGame, TimeClass } from '@/types/chess'

/**
 * Games you brought in yourself: an over-the-board game, a friend's, one from a book.
 * They go through the same shape as a synced game so the board, the engine, the review,
 * the drill and the patterns all work on them without knowing where they came from.
 */

/** Which side of the uploaded game is you. */
export type UploadSide = Color | 'detect'

export interface UploadOptions {
  side: UploadSide
  /** Your linked usernames, for `detect` — matched against the White and Black headers. */
  usernames: string[]
}

export interface UploadResult {
  games: SyncedGame[]
  /** Anything that was odd but not fatal, named per game so it can be acted on. */
  warnings: string[]
}

/**
 * Splits a file holding several games. A PGN collection separates games by starting a
 * fresh header block, so a line beginning `[Event` after some moves is the next game.
 * Text before the first one is ignored rather than guessed at.
 */
export function splitPgnGames(text: string): string[] {
  const lines = text.split(/\r?\n/)
  const games: string[] = []
  let current: string[] = []
  let sawMoves = false

  for (const line of lines) {
    const isHeader = line.startsWith('[')

    if (isHeader && sawMoves && current.length > 0) {
      games.push(current.join('\n'))
      current = []
      sawMoves = false
    }

    if (!isHeader && line.trim().length > 0) sawMoves = true
    current.push(line)
  }

  if (current.join('').trim().length > 0) games.push(current.join('\n'))
  return games.filter(game => game.trim().length > 0)
}

/**
 * FNV-1a over the thing that identifies a game — its moves and who played them. Two
 * pastes of the same game land on the same document id, so re-uploading updates rather
 * than duplicates, and `saveGames` merges, so a review written on it survives.
 */
function fingerprint(parts: string[]): string {
  let hash = 0x811c9dc5
  const text = parts.join('|')

  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }

  return hash.toString(16).padStart(8, '0')
}

/**
 * PGN dates are `2026.10.04`, sometimes with `??` where a part is unknown. The first
 * readable one wins — a lichess study chapter with `Date "????.??.??"` still has the day
 * it was written in `UTCDate`, which beats filing a game under today.
 */
function parsePgnDate(dates: (string | undefined)[], time: string | undefined): number {
  const date = dates.find(candidate => Number((candidate ?? '').split('.')[0]) >= 1500)
  const [year, month, day] = (date ?? '').split('.').map(part => Number(part))
  if (!Number.isFinite(year) || year < 1500) return Date.now()

  const [hour, minute, second] = (time ?? '').split(':').map(part => Number(part))
  return Date.UTC(
    year,
    Number.isFinite(month) ? month - 1 : 0,
    Number.isFinite(day) ? day : 1,
    Number.isFinite(hour) ? hour : 12,
    Number.isFinite(minute) ? minute : 0,
    Number.isFinite(second) ? second : 0,
  )
}

/** `Round "3"` as 3; `"3.1"` as 3; `"?"`, `"-"` or nothing as undefined. */
export function roundOf(raw: string | undefined): number | undefined {
  const round = Number.parseInt((raw ?? '').trim(), 10)
  return Number.isInteger(round) && round > 0 ? round : undefined
}

/**
 * When a game of a given day and round was played, for sorting: noon UTC plus a minute
 * per round, which every time zone files under the same day and the 6am rule leaves alone.
 * A PGN of an over-the-board game has no clock time worth trusting — a study's `UTCTime`
 * is when the chapter was written — so with a round the round decides the order.
 */
export function roundTime(day: number, round: number | undefined): number {
  const date = new Date(day)
  const noon = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12)
  return noon + (round ?? 0) * 60_000
}

/** A player the PGN did not name: lichess writes `?`, and `parseUpload` falls back to the colour. */
export function isUnnamed(name: string | undefined): boolean {
  const trimmed = (name ?? '').trim()
  return trimmed === '' || trimmed === '?' || trimmed === 'White' || trimmed === 'Black'
}

/** Whether a PGN says when it was played, or `parseUpload` had to fall back to today. */
export function hasPgnDate(pgn: string): boolean {
  const headers = pgnHeaders(pgn)
  return [headers.Date, headers.UTCDate].some(date => Number((date ?? '').split('.')[0]) >= 1500)
}

/**
 * The class a clock belongs to, by its base time, using the thresholds both providers
 * use. Only a rough bucket — the analysis filters by the control itself, because 10+0
 * and 15+10 are both "rapid" and behave nothing alike.
 */
export function timeClassOf(control: string): TimeClass {
  const base = Number(control.split('+')[0])
  if (!Number.isFinite(base) || base <= 0) return 'classical'
  if (base < 180) return 'bullet'
  if (base < 600) return 'blitz'
  if (base < 1800) return 'rapid'
  return 'classical'
}

function resultFor(raw: string | undefined, color: Color): GameResult | null {
  if (raw === '1/2-1/2') return 'draw'
  if (raw === '1-0') return color === 'white' ? 'win' : 'loss'
  if (raw === '0-1') return color === 'black' ? 'win' : 'loss'
  return null
}

/**
 * Which side you are: what you asked for, or whichever name matches one of yours, or
 * the way a lichess study turned the board — an over-the-board game names you as you
 * are, not as your username, and the study is turned to your side.
 */
function sideOf(
  side: UploadSide,
  usernames: string[],
  white: string,
  black: string,
  orientation: string | undefined,
): Color {
  if (side !== 'detect') return side

  const mine = usernames.map(name => name.trim().toLowerCase()).filter(name => name.length > 0)
  if (mine.includes(black.trim().toLowerCase())) return 'black'
  if (mine.includes(white.trim().toLowerCase())) return 'white'
  return orientation === 'black' ? 'black' : 'white'
}

/**
 * The headers of a pasted game, as a plain map.
 *
 * Exported because a model game needs exactly this and nothing else around it: who
 * played, where, when and what the result was, read off the PGN rather than typed in
 * again. An unreadable PGN gives an empty map rather than throwing — the caller is
 * usually a form being typed into.
 */
export function pgnHeaders(pgn: string): Record<string, string> {
  const chess = new Chess()
  try {
    chess.loadPgn(readablePgn(pgn))
  } catch {
    return {}
  }

  // chess.js has moved this between versions; both shapes are plain string maps.
  const raw = (chess as unknown as { header?: () => Record<string, string>; getHeaders?: () => Record<string, string> })
  return (raw.getHeaders?.() ?? raw.header?.() ?? {}) as Record<string, string>
}

/**
 * One pasted game. Returns null when there are no moves to read — an empty or unreadable
 * PGN is reported rather than stored, since a game with no moves is nothing to study.
 */
export function parseUpload(
  pgn: string,
  options: UploadOptions,
  index: number,
): { game: SyncedGame | null; warning: string | null } {
  const moves = movesFromPgn(pgn)
  const label = `Game ${index + 1}`

  if (moves.length === 0) {
    return { game: null, warning: `${label}: no moves could be read, so it was skipped.` }
  }

  const headers = pgnHeaders(pgn)
  const white = headers.White ?? 'White'
  const black = headers.Black ?? 'Black'
  const color = sideOf(options.side, options.usernames, white, black, headers.Orientation)

  const resolved = resultFor(headers.Result, color)
  // Canonical when it parses, empty when it does not: an unreadable clock should show
  // nothing rather than a control that no other game can be compared against.
  const control = timeControlKey((headers.TimeControl ?? '').trim()) ?? ''

  const round = roundOf(headers.Round)
  const whiteElo = Number(headers.WhiteElo)
  const blackElo = Number(headers.BlackElo)
  const mineElo = color === 'white' ? whiteElo : blackElo
  const theirsElo = color === 'white' ? blackElo : whiteElo

  const game: SyncedGame = {
    source: 'upload',
    sourceId: fingerprint([moves.join(' '), white, black, headers.Date ?? '']),
    url: headers.Link ?? headers.Site ?? '',
    playedAt:
      round === undefined
        ? parsePgnDate([headers.Date, headers.UTCDate], headers.UTCTime ?? headers.Time)
        : roundTime(parsePgnDate([headers.Date, headers.UTCDate], undefined), round),
    // set or left out, never undefined: Firestore refuses the whole document over one
    ...(round === undefined ? {} : { round }),
    timeClass: timeClassOf(control),
    timeControl: control,
    color,
    result: resolved ?? 'draw',
    termination: headers.Termination ?? 'unknown',
    opponent: color === 'white' ? black : white,
    opponentIsBot: false,
    opponentRating: Number.isFinite(theirsElo) ? theirsElo : null,
    userRating: Number.isFinite(mineElo) ? mineElo : null,
    eco: headers.ECO ?? null,
    openingName: headers.Opening ?? null,
    moves,
    clocks: clocksFromPgn(pgn),
  }

  return {
    game,
    warning:
      resolved === null
        ? `${label}: no finished result in the PGN. Stored as a draw, which only affects how it reads.`
        : null,
  }
}

/**
 * The name that plays in most of a file's games, when it plays in at least half of them.
 * A file of your own over-the-board games names you as you are rather than by any
 * username, so this is how `detect` finds you there — ahead of the way a study happened
 * to be turned, which is sometimes the opponent's side.
 */
export function regularPlayer(pgns: string[]): string | null {
  const counts = new Map<string, number>()
  for (const pgn of pgns) {
    const headers = pgnHeaders(pgn)
    for (const name of new Set([headers.White, headers.Black])) {
      const key = (name ?? '').trim().toLowerCase()
      if (key.length > 0 && key !== '?') counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  const [name, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [null, 0]
  return name && count >= 2 && count * 2 >= pgns.length ? name : null
}

/** A whole paste, which may hold one game or a file of them. */
export function parseUploads(text: string, options: UploadOptions): UploadResult {
  const games: SyncedGame[] = []
  const warnings: string[] = []
  const pgns = splitPgnGames(text)
  const regular = options.side === 'detect' ? regularPlayer(pgns.filter(pgn => movesFromPgn(pgn).length > 0)) : null
  const withRegular = regular ? { ...options, usernames: [...options.usernames, regular] } : options

  pgns.forEach((pgn, index) => {
    const { game, warning } = parseUpload(pgn, withRegular, index)
    if (game) games.push(game)
    if (warning) warnings.push(warning)
  })

  if (games.length === 0 && warnings.length === 0) {
    warnings.push('Nothing to read. Paste a PGN first.')
  }

  return { games, warnings }
}

/* ------------------------------------------- editing an upload after the fact */

/** The Edit form on an uploaded game's page, as typed. */
export interface UploadForm {
  /** `yyyy-mm-dd` */
  date: string
  round: string
  opponent: string
  opponentRating: string
  userRating: string
  result: GameResult
  /** `90+30`, or empty for no clock */
  clock: string
  /** `+8`, `-12`, or empty */
  ratingChange: string
  /** `FIDE rapid`, `Chile`, or empty */
  ratingList: string
}

/** What `updateUpload` writes. A null round, rating change or rating list is cleared. */
export interface UploadPatch {
  playedAt: number
  round: number | null
  opponent: string
  opponentRating: number | null
  userRating: number | null
  result: GameResult
  timeControl: string
  timeClass: TimeClass
  ratingChange: number | null
  ratingList: string | null
}

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** The form as the game stands, to start editing from. */
export function uploadForm(game: GameRecord): UploadForm {
  return {
    date: dayOf(game.playedAt),
    round: game.round === undefined ? '' : String(game.round),
    opponent: isUnnamed(game.opponent) ? '' : game.opponent,
    opponentRating: game.opponentRating === null ? '' : String(game.opponentRating),
    userRating: game.userRating === null ? '' : String(game.userRating),
    result: game.result,
    clock: game.timeControl ? formatTimeControl(game.timeControl) : '',
    ratingChange: game.ratingChange === undefined ? '' : formatDelta(game.ratingChange),
    ratingList: game.ratingList ?? '',
  }
}

/** A rating as typed: empty for none, and 0 allowed — FIDE's unrated, and everyone under 1400. */
const ratingOf = (raw: string): number | null | undefined => {
  if (raw.trim() === '') return null
  const value = Number(raw.trim())
  return Number.isInteger(value) && value >= 0 && value < 4000 ? value : undefined
}

/**
 * The form checked and turned into fields, or the names of the boxes that will not read.
 * The day and the round together decide `playedAt` — `roundTime` — so a tournament keeps
 * reading in the order it was played; the time of day is otherwise left as it was.
 */
export function uploadPatch(
  game: GameRecord,
  form: UploadForm,
  /** The rating lists already in use, which decide the spelling. */
  lists?: string[],
): { patch: UploadPatch; errors: [] } | { patch: null; errors: (keyof UploadForm)[] } {
  const errors: (keyof UploadForm)[] = []
  const day = Date.parse(`${form.date}T12:00:00Z`)
  if (!Number.isFinite(day)) errors.push('date')
  const round = form.round.trim() === '' ? null : (roundOf(form.round) ?? undefined)
  if (round === undefined) errors.push('round')
  const opponentRating = ratingOf(form.opponentRating)
  if (opponentRating === undefined) errors.push('opponentRating')
  const userRating = ratingOf(form.userRating)
  if (userRating === undefined) errors.push('userRating')
  const control = form.clock.trim() === '' ? '' : parseControlInput(form.clock)
  if (control === null) errors.push('clock')
  const ratingChange = parseDeltaInput(form.ratingChange)
  if (ratingChange === undefined) errors.push('ratingChange')
  if (errors.length > 0) return { patch: null, errors }

  const sameDay = form.date === dayOf(game.playedAt)
  const sameRound = (round ?? undefined) === game.round
  return {
    patch: {
      playedAt: sameDay && sameRound ? game.playedAt : roundTime(day, round ?? undefined),
      round: round!,
      opponent: form.opponent.trim() || game.opponent,
      opponentRating: opponentRating!,
      userRating: userRating!,
      result: form.result,
      timeControl: control!,
      timeClass: timeClassOf(control!),
      ratingChange: ratingChange!,
      ratingList: ratingListOf(form.ratingList, lists) ?? null,
    },
    errors: [],
  }
}

/** Whether writing this over the stored game would change anything. */
export function differs(body: object, stored: Record<string, unknown>): boolean {
  return Object.entries(body).some(([key, value]) => JSON.stringify(value) !== JSON.stringify(stored[key]))
}
