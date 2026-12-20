import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_FILTERS, UNCLASSIFIED_OPENING, patchFilters, readFilters, writeFilters } from './dashboard-filters'
import {
  branchAbove,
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
  const played = (id: string, pgn: string, color = 'white') =>
    ({ ...game(parseOpening(pgn).moves), id, color, result: 'win' }) as GameRecord
  const games = [
    played('child', '1. e4 c6 2. d4 d5 3. e5'),
    played('left', '1. e4 c6 2. d4 d5 3. Nc3 dxe4'),
    played('stayed', '1. e4 c6 2. Nf3 d5'),
    played('stayed2', '1. e4 c6 2. Nf3 g6'),
    played('ended', '1. e4 c6'),
    played('elsewhere', '1. c4 e5'),
  ]
  const keys = positionKeyMap(games)
  const filters = { ...DEFAULT_FILTERS, opening: 'caro' }
  const ids = (list: GameRecord[]) => list.map(entry => entry.id)
  const walk = (then: string[], opening = 'caro') => {
    const slice = scopeGames(games, tree, keys, { ...filters, opening, then })
    return branchesFrom(tree, findPath(tree, opening).at(-1) ?? null, then, slice, entry => keys.get(entry.id)!)
  }

  it('shows where a saved line was left, by them or by you', () => {
    const { moves, lines, ended } = walk([])
    expect(moves.map(move => [move.moves.join(' '), ids(move.games), move.unsaved])).toEqual([
      ['Nf3', ['stayed', 'stayed2'], 2],
      ['d4 d5 Nc3', ['left'], 1],
    ])
    expect(moves.map(move => move.instead)).toEqual([['d4'], ['e5']])
    expect(lines.map(entry => [entry.node.opening.id, ids(entry.games)])).toEqual([['slav', ['left']]])
    expect(ids(ended)).toEqual(['ended'])
  })

  it('folds your own moves in where they keep to the saved lines', () => {
    const more = [
      ...games,
      played('early', '1. e4 c6 2. d4 e6'),
      played('late', '1. e4 c6 2. d4 d5 3. e5'),
      played('mine', '1. e4 c6 2. d4 d5 3. Nc3 dxe4'),
    ]
    const map = positionKeyMap(more)
    const at = (then: string[], list = more) =>
      branchesFrom(tree, findPath(tree, 'caro')[0], then, scopeGames(list, tree, map, { ...filters, then }), entry => map.get(entry.id)!)
        .moves.map(move => move.moves.join(' '))
    expect(at([])).toEqual(['d4 d5 Nc3', 'Nf3', 'd4 e6'])
    expect(at(['d4'])).toEqual(['d5', 'e6'])
    // back goes past your move, and past what is only the way to a saved line
    const caro = findPath(tree, 'caro')[0]
    expect(branchAbove(caro, ['d4', 'e6'], 'white')).toEqual([])
    expect(branchAbove(caro, ['d4', 'd5', 'Nc3', 'dxe4'], 'white')).toEqual(['d4', 'd5', 'Nc3'])
    expect(branchAbove(caro, ['Nf3', 'd5', 'exd5', 'cxd5'], 'white')).toEqual(['Nf3', 'd5'])
  })

  it('branches on the white moves when you had Black, and on all of them when you had both', () => {
    const black = [played('b', '1. e4 c6 2. Nf3 d5', 'black')]
    const of = (list: GameRecord[]) =>
      branchesFrom(tree, findPath(tree, 'caro')[0], [], list, entry => positionKeyMap(list).get(entry.id)!)
        .moves.map(move => move.moves.join(' '))
    expect(of(black)).toEqual(['Nf3'])
    expect(of([...black, played('w', '1. e4 c6 2. Nc3 d5')])).toEqual(['Nf3', 'Nc3'])
  })

  it('delivers exactly the games each move counted, all the way down', () => {
    const check = (then: string[], opening: string) => {
      for (const move of walk(then, opening).moves) {
        const next = [...then, ...move.moves]
        expect(ids(scopeGames(games, tree, keys, { ...filters, opening, then: next }))).toEqual(ids(move.games))
        check(next, opening)
      }
    }
    check([], 'caro')
    check([], UNCLASSIFIED_OPENING)
    expect(walk([], UNCLASSIFIED_OPENING).moves.map(move => move.moves.join(' '))).toEqual(['c4 e5'])
  })

  it('names the saved line a move lands in, and knows when it stands on one', () => {
    expect(walk(['d4']).moves[0].lands?.opening.id).toBe('slav')
    const there = walk(['d4', 'd5'])
    expect(there.at?.opening.id).toBe('slav')
    expect(there.moves[0]).toMatchObject({ moves: ['Nc3', 'dxe4'], instead: [] })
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
