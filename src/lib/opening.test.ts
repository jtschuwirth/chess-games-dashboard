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
})
