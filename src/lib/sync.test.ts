import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchChessComGames } from './providers/chesscom'
import { ProviderError, type Span } from './providers/shared'
import { MAX_GAMES, fetchGames, reachOf } from './sync'
import { differs } from './upload'
import type { GameRecord, SyncedGame, TimeClass } from '@/types/chess'

const DAY = 24 * 60 * 60 * 1000
const game = (playedAt: number, timeClass: TimeClass = 'blitz') =>
  ({ source: 'lichess', sourceId: String(playedAt), playedAt, timeClass }) as GameRecord

afterEach(() => vi.unstubAllGlobals())

describe('what a sync asks for', () => {
  /** A site holding these games, answering the way the providers do. */
  const site = (all: GameRecord[]) => {
    const asked: { classes: TimeClass[]; span: Span; max: number }[] = []
    const fetchSpan = async (_: string, classes: TimeClass[], span: Span, max: number) => {
      asked.push({ classes, span, max })
      const inSpan = all
        .filter(g => classes.includes(g.timeClass))
        .filter(g => ('after' in span ? g.playedAt >= span.after : g.playedAt <= span.before))
        .sort((a, b) => ('after' in span ? a.playedAt - b.playedAt : b.playedAt - a.playedAt))
      const games: SyncedGame[] = inSpan.slice(0, max)
      return { games, warnings: [], reached: games.length >= max ? games[games.length - 1].playedAt : null }
    }
    return { asked, fetchSpan }
  }

  it('brings in every game over several capped syncs, newest first then back, with no hole', async () => {
    const now = Date.now()
    const old = Array.from({ length: 450 }, (_, i) => game(now - 300 * DAY + i * 1000))
    const { fetchSpan } = site(old)
    const first = await fetchGames('lichess', 'Someone', ['blitz'], 'new', undefined, [], fetchSpan)
    expect(first.games).toHaveLength(MAX_GAMES)
    expect(first.games[0].playedAt).toBe(old[449].playedAt)

    const have = new Set(first.games.map(g => g.playedAt))
    let reach = first.reach
    for (let i = 0; i < 2; i++) {
      const next = await fetchGames('lichess', 'someone', ['blitz'], 'older', reach, [], fetchSpan)
      next.games.forEach(g => have.add(g.playedAt))
      reach = next.reach
    }
    expect(have.size).toBe(450)

    // the start of the account: asking again asks nobody
    const done = site(old)
    await fetchGames('lichess', 'someone', ['blitz'], 'older', reach, [], done.fetchSpan)
    expect(done.asked).toEqual([])

    // 300 played since, more than one sync holds
    const since = Array.from({ length: 300 }, (_, i) => game(now - DAY + i * 1000))
    const later = site([...old, ...since])
    const one = await fetchGames('lichess', 'someone', ['blitz'], 'new', reach, [], later.fetchSpan)
    expect(one.more).toBe(true)
    const two = await fetchGames('lichess', 'someone', ['blitz'], 'new', one.reach, [], later.fetchSpan)
    expect(two.more).toBe(false)
    expect(new Set([...one.games, ...two.games].map(g => g.playedAt)).size).toBe(300)
  })

  it('asks once for classes that are level, and never past the cap', async () => {
    const { asked, fetchSpan } = site([])
    const { reach } = await fetchGames('lichess', 'a', ['blitz', 'rapid'], 'new', undefined, [], fetchSpan)
    await fetchGames('lichess', 'a', ['blitz', 'rapid', 'bullet'], 'new', reach, [], fetchSpan)
    expect(asked.map(a => a.classes)).toEqual([['blitz', 'rapid'], ['blitz', 'rapid'], ['bullet']])
    expect(asked.every(a => a.max <= MAX_GAMES)).toBe(true)
  })

  it('carries on from the stored games of an account synced before, until the username changes', () => {
    const games = [game(10 * DAY), game(20 * DAY), game(30 * DAY, 'rapid')]
    expect(reachOf('lichess', 'a', 'blitz', undefined, games)).toEqual({ since: 18 * DAY, until: 10 * DAY })
    expect(reachOf('lichess', 'a', 'bullet', undefined, games)).toBeNull()
    const stored = { 'lichess:a:blitz': { since: 1, until: 0 } }
    expect(reachOf('lichess', 'A', 'blitz', stored, games)).toEqual({ since: 1, until: 0 })
    expect(reachOf('lichess', 'b', 'blitz', stored, games)).toBeNull()
    expect(reachOf('chesscom', 'b', 'blitz', stored, games)).toBeNull()
  })
})

describe('chess.com', () => {
  it('reads only the months it needs, at most twelve, and says where it stopped', async () => {
    const months = Array.from({ length: 30 }, (_, i) =>
      `https://api.chess.com/pub/player/a/games/${2024 + Math.floor(i / 12)}/${String((i % 12) + 1).padStart(2, '0')}`)
    const fetched: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url)
      return Response.json(url.endsWith('archives') ? { archives: months } : { games: [] })
    })
    const recent = await fetchChessComGames('a', ['blitz'], { after: Date.UTC(2026, 4, 20) }, 200)
    expect(fetched.slice(1)).toEqual(months.slice(28))
    expect(recent.reached).toBeNull()

    fetched.length = 0
    const back = await fetchChessComGames('a', ['blitz'], { before: Date.UTC(2026, 5, 20) }, 200)
    expect(fetched.slice(1)).toEqual(months.slice(18).reverse())
    fetched.length = 0
    await fetchChessComGames('a', ['blitz'], { before: back.reached as number }, 200)
    expect(fetched).toContain(months[17])
  })

  it('says when the site asks us to slow down', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 429 }))
    await expect(fetchChessComGames('a', ['blitz'], { after: 0 }, 200)).rejects.toMatchObject({ status: 429 })
    await expect(fetchChessComGames('a', ['blitz'], { after: 0 }, 200)).rejects.toBeInstanceOf(ProviderError)
  })
})

describe('saving only what changed', () => {
  it('compares what it would write, and nothing else on the game', () => {
    const stored = { moves: ['e4', 'e5'], clocks: null, userRating: 1500, review: { notes: 'x' } }
    expect(differs({ moves: ['e4', 'e5'], clocks: null, userRating: 1500 }, stored)).toBe(false)
    expect(differs({ userRating: 1508 }, stored)).toBe(true)
    expect(differs({ ratingChange: 8 }, stored)).toBe(true)
  })
})
