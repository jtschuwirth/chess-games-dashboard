import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_FILTERS, UNCLASSIFIED_OPENING, patchFilters, readFilters, writeFilters } from './dashboard-filters'
import {
  branchesFrom,
  buildOpeningTree,
  findPath,
  formatMoves,
  normalizeOpening,
  parseOpening,
  searchLines,
} from './opening'
import { positionKeyMap, scopeGames } from './scope'
import type { GameRecord } from '@/types/chess'

const game = (moves: string[]) => ({ id: 'cached-game', moves }) as unknown as GameRecord

describe('positionKeyMap', () => {
  it('replays a game once, and again when its moves change', () => {
    const first = positionKeyMap([game(['e4', 'e5'])]).get('cached-game')
    expect(positionKeyMap([game(['e4', 'e5'])]).get('cached-game')).toBe(first)

    const changed = positionKeyMap([game(['d4'])]).get('cached-game')
    expect(changed).not.toBe(first)
    expect(changed?.size).toBe(1)
  })

  it('replays nothing to list all games', () => {
    const get = vi.fn()
    expect(scopeGames([game(['e4'])], [], { get }, DEFAULT_FILTERS)).toHaveLength(1)
    expect(get).not.toHaveBeenCalled()
  })
})

describe('the moves after a line', () => {
  const line = (id: string, pgn: string) =>
    normalizeOpening({ id, name: id, color: 'any', ...parseOpening(pgn) } as unknown as Parameters<
      typeof normalizeOpening
    >[0])
  const tree = buildOpeningTree([
    line('caro', '1. e4 c6'),
    line('advance', '1. e4 c6 2. d4 d5 3. e5'),
    // reached from the Caro by transposition: 1. e4 c6 2. d4 d5
    line('slav', '1. d4 d5 2. e4 c6'),
  ])
  const played = (id: string, pgn: string) =>
    ({ ...game(parseOpening(pgn).moves), id, userColor: 'white', result: 'win' }) as GameRecord
  const games = [
    played('child', '1. e4 c6 2. d4 d5 3. e5'),
    played('left', '1. e4 c6 2. d4 d5 3. Nc3'),
    played('stayed', '1. e4 c6 2. Nf3 d5'),
    played('stayed2', '1. e4 c6 2. Nf3 g6'),
    played('ended', '1. e4 c6'),
    played('elsewhere', '1. c4'),
  ]
  const keys = positionKeyMap(games)
  const filters = { ...DEFAULT_FILTERS, opening: 'caro' }
  const ids = (list: GameRecord[]) => list.map(entry => entry.id)
  const walk = (then: string[], opening = 'caro') => {
    const slice = scopeGames(games, tree, keys, { ...filters, opening, then })
    return branchesFrom(tree, findPath(tree, opening).at(-1) ?? null, then, slice, entry => keys.get(entry.id)!)
  }

  it('offers each unsaved next move, and where the games went later', () => {
    const { moves, lines, ended } = walk([])
    expect(moves.map(move => [move.san, ids(move.games), move.unsaved])).toEqual([
      ['d4', ['child', 'left'], 1],
      ['Nf3', ['stayed', 'stayed2'], 2],
    ])
    expect(lines.map(entry => [entry.node.opening.id, ids(entry.games)])).toEqual([['slav', ['left']]])
    expect(ids(ended)).toEqual(['ended'])
  })

  it('delivers exactly the games each move counted, all the way down', () => {
    const check = (then: string[], opening: string) => {
      for (const move of walk(then, opening).moves) {
        const next = [...then, move.san]
        expect(ids(scopeGames(games, tree, keys, { ...filters, opening, then: next }))).toEqual(ids(move.games))
        check(next, opening)
      }
    }
    check([], 'caro')
    check([], UNCLASSIFIED_OPENING)
    expect(walk([], UNCLASSIFIED_OPENING).moves.map(move => move.san)).toEqual(['c4'])
  })

  it('names the saved line a move lands in, and knows when it stands on one', () => {
    expect(walk(['d4']).moves[0].lands?.opening.id).toBe('slav')
    const there = walk(['d4', 'd5'])
    expect(there.at?.opening.id).toBe('slav')
    expect(there.moves.find(move => move.san === 'e5')?.lands?.opening.id).toBe('advance')
  })

  it('survives the address and is dropped with the opening', () => {
    const picked = patchFilters(filters, { then: ['Bb5+', 'O-O', 'e8=Q#'] })
    expect(readFilters(new URLSearchParams(writeFilters(picked))).then).toEqual(picked.then)
    expect(readFilters(new URLSearchParams('then=e4,nonsense')).then).toEqual([])
    expect(patchFilters(picked, { color: 'white' }).then).toEqual(picked.then)
    expect(patchFilters(picked, { opening: 'advance' }).then).toEqual([])
  })

  it('finds saved lines by name or by moves, with the lines above them', () => {
    const found = searchLines(tree, '2.d4 d5 3.e5', 'any')
    expect([...found.matches]).toEqual(['advance'])
    expect([...found.leads]).toEqual(['caro'])
    expect([...searchLines(tree, 'SLAV', 'any').matches]).toEqual(['slav'])
  })

  it('numbers moves from where they were played', () => {
    expect(formatMoves(['Nc6', 'Nf3'], 7)).toBe('4… Nc6 5. Nf3')
  })
})
