import { describe, expect, it } from 'vitest'
import { groupBySubvariation, type Arrival, type OpeningNode } from './opening'
import type { OpeningLine } from '@/types/chess'

const node = (id: string, children: OpeningNode[] = []): OpeningNode => ({
  opening: { id, name: id } as OpeningLine,
  children,
  depth: 0,
})

// Caro › Advance, Caro › Exchange › Panov; Scandi alone
const panov = node('panov')
const exchange = node('exchange', [panov])
const advance = node('advance')
const caro = node('caro', [advance, exchange])
const scandi = node('scandi')
const tree = [caro, scandi]

/** `count` games ending at `end`, having passed through `via` first. */
function games(count: number, end: OpeningNode, ...via: OpeningNode[]) {
  return Array.from({ length: count }, (_, i) => ({
    id: `${end.opening.id}-${i}`,
    arrivals: [...via, end].map((n, ply) => ({ node: n, ply, played: true }) as Arrival),
  }))
}

describe('rating by sub-variation', () => {
  const all = [
    ...games(6, advance, caro),
    ...games(2, panov, caro, exchange),
    ...games(1, exchange, caro),
    ...games(2, caro),
    ...games(3, scandi),
  ]
  const { rows, few } = groupBySubvariation(tree, [], all)
  const named = Object.fromEntries(
    rows.map(row => [row.chain.map(n => n.opening.id).join('>'), row.gameIds.length]),
  )

  it('names a deep line once it holds five games, and folds the rest into its parent', () => {
    // the Panov's 2 and the Exchange's 1 are too few, so they join the Caro's own 2
    expect(named).toEqual({ 'caro>advance': 6, caro: 5 })
  })

  it('does not make a row of a branch under five, and says so in few', () => {
    expect(named.scandi).toBeUndefined()
    expect(few).toHaveLength(3)
  })

  it('keeps a game at the line it played into, not a sibling it transposed into', () => {
    // 4 play into the Advance; 1 more plays it and then transposes into the Panov
    const wandered = games(1, panov, caro, advance, exchange)
    wandered[0].arrivals[2].played = false
    wandered[0].arrivals[3].played = false
    const { rows } = groupBySubvariation(tree, [], [...games(4, advance, caro), ...wandered])
    expect(rows.map(row => [row.chain.at(-1)!.opening.id, row.gameIds.length])).toEqual([['advance', 5]])
  })

  it('gives a line the same row at the top level as with its parent picked', () => {
    // 11 games reach Exchange › Panov only by transposition: they played the Caro and nothing under it
    const transposed = games(11, panov, caro, exchange).map(game => ({
      ...game,
      arrivals: game.arrivals.map((arrival, i) => ({ ...arrival, played: i === 0 })),
    }))
    const slice = [...transposed, ...games(8, exchange, caro), ...games(3, caro)]
    const rowsAt = (selection: OpeningNode[]) =>
      Object.fromEntries(
        groupBySubvariation(tree, selection, slice).rows.map(row => [row.chain.at(-1)!.opening.id, row.gameIds.length]),
      )

    expect(rowsAt([])).toEqual({ panov: 11, exchange: 8 })
    expect(rowsAt([caro])).toEqual({ panov: 11, exchange: 8 })
  })

  it('splits a row into the lines its games went into, none left out', () => {
    const slice = [...games(2, panov, caro, exchange), ...games(1, exchange, caro), ...games(2, caro)]
    const { rows, leftover, few } = groupBySubvariation(tree, [caro], slice, 1)
    expect(rows.map(row => [row.chain.at(-1)!.opening.id, row.gameIds.length])).toEqual([
      ['panov', 2],
      ['exchange', 1],
    ])
    expect(leftover).toHaveLength(2)
    expect(few).toHaveLength(0)
  })

  it('sends a game in a branch under five to another line it reached, not only to its parent', () => {
    // 4 play the Advance; 2 more reach it and then the Panov, a branch of two
    const both = games(2, panov, caro, advance, exchange)
    const { rows } = groupBySubvariation(tree, [caro], [...games(4, advance, caro), ...both])
    expect(rows.map(row => [row.chain.at(-1)!.opening.id, row.gameIds.length])).toEqual([['advance', 6]])
  })

  it('at one depth, files a game at the sibling it transposed into over the one it played', () => {
    // 4 play the Advance; 2 more play it and then transpose into the Exchange, a sibling
    const wandered = games(2, exchange, caro, advance).map(game => ({
      ...game,
      arrivals: game.arrivals.map((arrival, i) => ({ ...arrival, played: i < 2 })),
    }))
    const slice = [...games(4, advance, caro), ...wandered, ...games(3, exchange, caro)]
    const { rows } = groupBySubvariation(tree, [caro], slice)
    // the Exchange is where they ended up: 3 + 2, and the Advance's own 4 are too few
    expect(rows.map(row => [row.chain.at(-1)!.opening.id, row.gameIds.length])).toEqual([['exchange', 5]])
  })
})
