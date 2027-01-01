/**
 * Other players: strong ones whose games show how your openings are played, and the
 * people you may meet at a tournament.
 *
 * Their games are kept apart from yours, packed many to a document, so nothing counting
 * your results can see them and a thousand games cost a handful of reads and writes.
 */
import { emptyModelGame } from './model-game'
import { START_FEN, toPgn, treeFromMoves } from './movetree'
import { findPath, flattenTree, gameMatchesOpening, gamePositionKeys, positionKey, type GameKeys, type OpeningNode } from './opening'
import { readTags } from './study-tags'
import type {
  Color,
  GameRecord,
  GameResult,
  ModelGame,
  NewModelGame,
  NewPlayer,
  PgnResult,
  PlayerAccount,
  PlayerRecord,
  ProviderSource,
  SyncedGame,
} from '@/types/chess'

export const PLAYER_KIND_LABEL = { opponent: 'Opponent', strong: 'Strong player' } as const

export function emptyPlayer(createdAt: number): NewPlayer {
  return {
    name: '',
    kind: 'opponent',
    accounts: [],
    aliases: [],
    notes: '',
    tags: [],
    gameIds: [],
    modelIds: [],
    openingIds: [],
    createdAt,
  }
}

const words = (raw: unknown): string[] =>
  Array.isArray(raw) ? [...new Set(raw.filter((s): s is string => typeof s === 'string' && s.trim() !== '').map(s => s.trim()))] : []

/** What the form may write: never the reach or the stored games, which a fetch owns. */
export function playerBody(player: NewPlayer): NewPlayer {
  return {
    name: player.name.trim(),
    kind: player.kind,
    accounts: player.accounts.map(({ source, username }) => ({ source, username })),
    aliases: words(player.aliases),
    notes: player.notes.trim(),
    tags: readTags(player.tags),
    gameIds: words(player.gameIds),
    modelIds: words(player.modelIds),
    openingIds: words(player.openingIds),
    createdAt: player.createdAt,
  }
}

export function normalizePlayer(raw: Partial<PlayerRecord> & { id: string }): PlayerRecord {
  return {
    id: raw.id,
    ...playerBody({
      name: raw.name ?? '',
      kind: raw.kind === 'strong' ? 'strong' : 'opponent',
      accounts: (raw.accounts ?? []).filter(account => account?.username),
      aliases: raw.aliases ?? [],
      notes: raw.notes ?? '',
      tags: raw.tags ?? [],
      gameIds: raw.gameIds ?? [],
      modelIds: raw.modelIds ?? [],
      openingIds: raw.openingIds ?? [],
      createdAt: raw.createdAt ?? 0,
    }),
    ...(raw.reach && { reach: raw.reach }),
    ...(raw.games && { games: raw.games }),
  }
}

/** A box of usernames, separated by commas or spaces. A pasted profile link is its last part. */
export function parseAccounts(source: ProviderSource, text: string): PlayerAccount[] {
  const names = text
    .split(/[\s,]+/)
    .map(part => part.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop()!.replace(/^@/, ''))
    .filter(Boolean)
  const seen = new Set<string>()
  return names.flatMap(username => {
    const key = username.toLowerCase()
    if (seen.has(key)) return []
    seen.add(key)
    return [{ source, username }]
  })
}

export const accountUrl = ({ source, username }: PlayerAccount) =>
  source === 'lichess'
    ? `https://lichess.org/@/${encodeURIComponent(username)}`
    : `https://www.chess.com/member/${encodeURIComponent(username)}`

/* ------------------------------------------------------------ whose game it is */

function nameWords(name: string): string[] {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word.length > 1)
}

/**
 * Whether two spellings name one person: `Keymer, Vincent` and `Vincent Keymer`, or a
 * full name against the same one with a second surname. One word alone has to be the whole
 * of both, or every Sergei would be the same player.
 */
export function sameName(a: string, b: string): boolean {
  const [short, long] = [nameWords(a), nameWords(b)].sort((x, y) => x.length - y.length)
  if (short.length === 0) return false
  if (short.length === 1 && long.length > 1) return false
  return short.every(word => long.includes(word))
}

const isCalled = (player: PlayerRecord, name: string) =>
  [player.name, ...player.aliases].some(own => sameName(own, name))

/** Whether this game of yours was against them. */
export function isAgainst(player: PlayerRecord, game: GameRecord): boolean {
  if (player.gameIds.includes(game.id)) return true
  const opponent = game.opponent.toLowerCase()
  const account = player.accounts.some(
    ({ source, username }) =>
      (game.source === source || game.source === 'upload') && username.toLowerCase() === opponent,
  )
  return account || (game.source === 'upload' && isCalled(player, game.opponent))
}

/** The side they had in a model game, or null when it is not theirs. */
export function sideInModel(player: PlayerRecord, game: ModelGame): Color | null {
  if (isCalled(player, game.white)) return 'white'
  if (isCalled(player, game.black)) return 'black'
  // tied by hand under a name nobody recognises: the side the game is read from
  return player.modelIds.includes(game.id) ? (game.line.orientation ?? 'white') : null
}

/* ------------------------------------------------------------- the stored games */

/** One of their games, from their side of the board. */
export interface PlayerGame extends GameRecord {
  playerId: string
  player: string
  /** The account it was fetched from. Absent on a game of yours and on a model game. */
  by?: string
  /** Where it opens in this app, for a game that is already in it. */
  href?: string
}

export type FetchedGame = SyncedGame & { by: string }

/** Well under Firestore's 1 MiB a document, leaving room for accents. */
const PART_CHARS = 700_000

/** Newest first and without the clocks, each game once, cut into documents. */
export function packGames(games: FetchedGame[]): { count: number; parts: string[] } {
  const byId = new Map(games.map(game => [`${game.source}:${game.sourceId}`, game]))
  const rows = [...byId.values()]
    .sort((a, b) => b.playedAt - a.playedAt)
    // JSON leaves an undefined field out
    .map(game => JSON.stringify({ ...game, clocks: undefined, moves: game.moves.join(' ') }))
  const parts: string[][] = []
  let size = Infinity
  for (const row of rows) {
    if (size + row.length > PART_CHARS) {
      parts.push([])
      size = 0
    }
    parts[parts.length - 1].push(row)
    size += row.length + 1
  }
  return { count: rows.length, parts: parts.map(part => `[${part.join(',')}]`) }
}

export function unpackGames(parts: string[]): FetchedGame[] {
  return parts.flatMap(part =>
    (JSON.parse(part) as (Omit<FetchedGame, 'moves'> & { moves: string })[]).map(game => ({
      ...game,
      clocks: null,
      moves: game.moves ? game.moves.split(' ') : [],
    })),
  )
}

const OTHER: Record<Color, Color> = { white: 'black', black: 'white' }
const TURNED: Record<GameResult, GameResult> = { win: 'loss', loss: 'win', draw: 'draw' }

/** The same game from the other chair. */
export function otherSide<T extends GameRecord>(game: T): T {
  return {
    ...game,
    color: OTHER[game.color],
    result: TURNED[game.result],
    userRating: game.opponentRating,
    opponentRating: game.userRating,
  }
}

const SCORE: Record<PgnResult, GameResult | null> = {
  '1-0': 'win',
  '0-1': 'loss',
  '1/2-1/2': 'draw',
  '*': null,
}

/**
 * Everything known of how they play: what was fetched, your own games against them and
 * the model games they are in, each once.
 */
export function gamesOf(
  player: PlayerRecord,
  fetched: FetchedGame[],
  mine: GameRecord[],
  models: ModelGame[],
): PlayerGame[] {
  const own = { playerId: player.id, player: player.name }
  const out = new Map<string, PlayerGame>()

  for (const game of fetched) {
    if (game.opponentIsBot) continue
    // an account taken off them keeps its games stored, in case it is put back
    if (!player.accounts.some(a => a.source === game.source && a.username.toLowerCase() === game.by.toLowerCase())) continue
    const id = `${game.source}_${game.sourceId}`
    out.set(id, { ...game, id, ...own })
  }
  for (const game of mine) {
    if (!isAgainst(player, game)) continue
    out.set(game.id, { ...otherSide(game), opponent: 'You', href: `/games/${game.id}`, ...own })
  }
  // one kept as a model game from here is the same game twice
  const byMoves = new Map([...out.values()].map(game => [game.moves.join(' '), game]))
  for (const game of models) {
    const color = sideInModel(player, game)
    const result = SCORE[game.result]
    if (!color || !result || game.line.startFen) continue
    const same = byMoves.get(game.line.moves.join(' '))
    if (same) {
      same.href ??= `/models/${game.id}`
      continue
    }
    out.set(`model_${game.id}`, {
      id: `model_${game.id}`,
      source: 'upload',
      sourceId: game.id,
      url: '',
      playedAt: Date.UTC(game.year ?? 1970, 0, 2),
      timeClass: 'classical',
      timeControl: '',
      color,
      result: color === 'white' ? result : TURNED[result],
      termination: '',
      opponent: color === 'white' ? game.black : game.white,
      opponentIsBot: false,
      opponentRating: null,
      userRating: null,
      eco: null,
      openingName: game.event || null,
      moves: game.line.moves,
      clocks: null,
      href: `/models/${game.id}`,
      ...own,
    })
  }
  return [...out.values()].sort((a, b) => b.playedAt - a.playedAt)
}

/* --------------------------------------------------------------- what they play */

// shortcut: 40 half-moves deep, where your own games are read to 60, because a tournament's
// worth of players is ten thousand games held at once; raise it if a saved line is longer
const PREP_PLY = 40
const replays = new WeakMap<string[], GameKeys>()

export function prepKeys(game: GameRecord): GameKeys {
  let keys = replays.get(game.moves)
  if (!keys) {
    keys = gamePositionKeys(game.moves, PREP_PLY)
    replays.set(game.moves, keys)
  }
  return keys
}

/** The games that reached each saved line or anything under it, by opening id. */
export function gamesByLine<T extends GameRecord>(
  tree: OpeningNode[],
  games: T[],
  keysOf: (game: GameRecord) => GameKeys = prepKeys,
): Map<string, Set<T>> {
  const out = new Map<string, Set<T>>()
  const walk = (node: OpeningNode): Set<T> => {
    const reached = new Set(games.filter(game => gameMatchesOpening(game, keysOf(game), node.opening)))
    for (const child of node.children) for (const game of walk(child)) reached.add(game)
    out.set(node.opening.id, reached)
    return reached
  }
  tree.forEach(walk)
  return out
}

/** The lines linked to a player, named from the top. One deleted since is left out. */
export function linkedLines(tree: OpeningNode[], ids: string[]): { node: OpeningNode; name: string }[] {
  return flattenTree(tree)
    .filter(node => ids.includes(node.opening.id))
    .map(node => ({ node, name: findPath(tree, node.opening.id).map(step => step.opening.name).join(' › ') }))
}

const START_KEY = positionKey(START_FEN)

/** The games that stood in this position, however they got there, and what each played next. */
export function gamesAt<T extends GameRecord>(
  games: T[],
  fen: string,
  keysOf: (game: GameRecord) => GameKeys = prepKeys,
): { games: T[]; next: { san: string; games: T[] }[] } {
  const key = positionKey(fen)
  const here: T[] = []
  const next = new Map<string, T[]>()
  for (const game of games) {
    const ply = key === START_KEY ? 0 : keysOf(game).get(key)
    if (ply === undefined) continue
    here.push(game)
    const san = game.moves[ply]
    if (san) next.set(san, [...(next.get(san) ?? []), game])
  }
  return {
    games: here,
    next: [...next].map(([san, list]) => ({ san, games: list })).sort((a, b) => b.games.length - a.games.length),
  }
}

/** One of their games as a model game, opened where you were reading it. */
export function toModelGame(game: PlayerGame, startPly: number, createdAt: number): NewModelGame {
  const white = game.color === 'white'
  const won: PgnResult = white ? '1-0' : '0-1'
  const lost: PgnResult = white ? '0-1' : '1-0'
  const blank = emptyModelGame(createdAt)
  return {
    ...blank,
    white: white ? game.player : game.opponent,
    black: white ? game.opponent : game.player,
    event: `${game.source === 'lichess' ? 'Lichess' : 'Chess.com'} ${game.timeClass}`,
    year: new Date(game.playedAt).getUTCFullYear(),
    result: game.result === 'win' ? won : game.result === 'loss' ? lost : '1/2-1/2',
    line: {
      ...blank.line,
      pgn: toPgn(treeFromMoves(game.moves)),
      moves: game.moves,
      startPly,
      orientation: game.color,
    },
  }
}
