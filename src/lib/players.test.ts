import { describe, expect, it } from 'vitest'
import { emptyModelGame } from './model-game'
import { fenAt, mainPath, treeFromMoves } from './movetree'
import { buildOpeningTree, normalizeOpening, parseOpening } from './opening'
import {
  gamesAt,
  gamesByLine,
  gamesOf,
  isAgainst,
  linkedLines,
  normalizePlayer,
  otherSide,
  packGames,
  parseAccounts,
  playerBody,
  sameName,
  toModelGame,
  unpackGames,
  type FetchedGame,
} from './players'
import type { GameRecord } from '@/types/chess'

const fetched = (id: string, line: string, more: Partial<FetchedGame> = {}): FetchedGame => ({
  source: 'lichess', sourceId: id, url: `https://lichess.org/${id}`, playedAt: 1, timeClass: 'blitz',
  timeControl: '180+2', color: 'white', result: 'win', termination: 'mate', opponent: 'someone', opponentIsBot: false,
  opponentRating: 2400, userRating: 2600, eco: null, openingName: 'Grünfeld', moves: line.split(' '), clocks: [1, 2], by: 'Vin',
  ...more,
})
const keymer = normalizePlayer({
  id: 'k', name: 'Keymer, Vincent', kind: 'strong', accounts: [{ source: 'lichess', username: 'vin' }], aliases: ['Keymer'],
})
const line = (id: string, pgn: string, color: 'white' | 'black') =>
  normalizeOpening({ id, name: id, pgn, color, ...parseOpening(pgn) })

describe('players', () => {
  it('reads usernames and profile links, each once', () => {
    expect(parseAccounts('lichess', 'https://lichess.org/@/Zhigalko_Sergei, zhigalko_sergei other/').map(a => a.username)).toEqual([
      'Zhigalko_Sergei',
      'other',
    ])
  })

  it('knows one person by two spellings and not two by one word', () => {
    expect(sameName('Keymer, Vincent', 'Vincent Keymer')).toBe(true)
    expect(sameName('José Pérez', 'Perez Soto, Jose')).toBe(true)
    expect(sameName('Sergei', 'Zhigalko, Sergei')).toBe(false)
    expect(sameName('', '')).toBe(false)
  })

  it('matches your games by account, by name only when imported, and by hand', () => {
    const game = (more: object) => ({ ...fetched('x', 'e4'), id: 'g', ...more }) as GameRecord
    expect(isAgainst(keymer, game({ opponent: 'VIN' }))).toBe(true)
    expect(isAgainst(keymer, game({ opponent: 'VIN', source: 'chesscom' }))).toBe(false)
    expect(isAgainst(keymer, game({ opponent: 'Vincent Keymer', source: 'upload' }))).toBe(true)
    expect(isAgainst(keymer, game({ opponent: 'Vincent Keymer' }))).toBe(false)
    expect(isAgainst({ ...keymer, gameIds: ['g'] }, game({ opponent: '?' }))).toBe(true)
  })

  it('packs games whole, once each, into documents Firestore takes', () => {
    const many = Array.from({ length: 5000 }, (_, i) => fetched(String(i), 'e4 e5 Nf3', { playedAt: i }))
    const { count, parts } = packGames([...many, many[0]])
    expect(count).toBe(5000)
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) expect(new TextEncoder().encode(part).length).toBeLessThan(1_000_000)
    const back = unpackGames(parts)
    expect(back).toHaveLength(5000)
    expect(back[0]).toEqual({ ...many[4999], clocks: null })
    expect(packGames([])).toEqual({ count: 0, parts: [] })
  })

  it('never lets the form write what a fetch owns', () => {
    const body = playerBody({ ...keymer, reach: {}, games: { count: 1, parts: 1, at: 1 } } as never)
    expect(body).not.toHaveProperty('reach')
    expect(body).not.toHaveProperty('games')
  })

  it('reads fetched, own and model games as one set from their side, each game once', () => {
    const mine = { ...fetched('b', 'd4 d5', { opponent: 'vin', color: 'black', result: 'loss' }), id: 'lichess_b' } as GameRecord
    const [first] = gamesOf(keymer, [fetched('a', 'e4 c6')], [], [])
    const kept = { ...toModelGame(first, 1, 1), id: 'm1' }
    const book = { ...emptyModelGame(1), id: 'm2', white: 'Someone', black: 'V. Keymer; Keymer', result: '0-1' as const }
    const own = { ...book, black: 'Keymer', line: { ...book.line, moves: ['c4'] } }
    const games = gamesOf(
      keymer,
      [fetched('a', 'e4 c6'), fetched('b', 'd4 d5'), fetched('c', 'c4', { by: 'gone' })],
      [mine],
      [kept, own],
    )
    expect(games.map(game => [game.id, game.color, game.result, game.href]).sort()).toEqual([
      ['lichess_a', 'white', 'win', '/models/m1'],
      ['lichess_b', 'white', 'win', '/games/lichess_b'],
      ['model_m2', 'black', 'win', '/models/m2'],
    ])
  })

  it('counts a saved line from either chair, a parent covering its children', () => {
    const tree = buildOpeningTree([line('caro', '1. e4 c6', 'black'), line('advance', '1. e4 c6 2. d4 d5 3. e5', 'black')])
    const theirs = gamesOf(keymer, [fetched('a', 'e4 c6 d4 d5 e5'), fetched('b', 'd4 c6 e4 d5 e5'), fetched('c', 'd4 d5')], [], [])
    // they had White, so your Black lines are met from the other chair only
    expect(gamesByLine(tree, theirs).get('caro')!.size).toBe(0)
    const seated = gamesByLine(tree, theirs.map(otherSide))
    expect(seated.get('advance')!.size).toBe(2)
    expect(seated.get('caro')!.size).toBe(2)
    expect([...seated.get('caro')!].every(game => game.result === 'loss')).toBe(true)
  })

  it('names linked lines from the top, without the deleted ones', () => {
    const tree = buildOpeningTree([line('caro', '1. e4 c6', 'black'), line('advance', '1. e4 c6 2. d4 d5 3. e5', 'black')])
    expect(linkedLines(tree, ['gone', 'advance']).map(({ node, name }) => [node.opening.id, name])).toEqual([
      ['advance', 'caro › advance'],
    ])
    expect(playerBody({ ...keymer, openingIds: ['advance', 'advance'] }).openingIds).toEqual(['advance'])
    expect(keymer.openingIds).toEqual([])
  })

  it('finds a position by any move order and what was played from it', () => {
    const games = gamesOf(keymer, [fetched('a', 'e4 c6 d4 d5'), fetched('b', 'd4 c6 e4 g6'), fetched('c', 'd4 c6 e4')], [], [])
    const tree = treeFromMoves(['e4', 'c6', 'd4'])
    const here = gamesAt(games, fenAt(tree, mainPath(tree, 3)))
    expect(here.games).toHaveLength(3)
    expect(here.next.map(({ san, games: played }) => [san, played.length]).sort()).toEqual([['d5', 1], ['g6', 1]])
    expect(gamesAt(games, fenAt(tree, [])).next[0]).toMatchObject({ san: 'd4' })
  })
})
