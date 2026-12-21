import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_FILTERS, UNCLASSIFIED_OPENING, patchFilters, readFilters, writeFilters } from './dashboard-filters'
import {
  branchAbove,
  branchesFrom,
  buildOpeningTree,
  findPath,
  lineNameFrom,
  formatMoves,
  normalizeOpening,
  openingBody,
  openingTagNodes,
  openingTagsInUse,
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
    ])
    expect(moves.map(move => move.instead)).toEqual([['d4']])
    expect(lines.map(entry => [entry.node.opening.id, ids(entry.games)])).toEqual([['slav', ['left']]])
    expect(ids(ended)).toEqual(['ended'])
    // it left after reaching the Slav's position, so the Slav is where that shows
    expect(walk([], 'slav').moves.map(move => move.moves.join(' '))).toContain('Nc3 dxe4')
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
    expect(at([])).toEqual(['Nf3', 'd4 e6'])
    expect(at(['d4'])).toEqual(['e6'])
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

  it('files a move that lands in a saved line under that line, and knows when it stands on one', () => {
    const landing = walk(['d4'])
    expect(landing.moves).toEqual([])
    expect(landing.lines).toMatchObject([{ node: { opening: { id: 'slav' } } }])
    expect(ids(landing.lines[0].games)).toEqual(['child', 'left'])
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

  it('spells a line out from where it parts with the picked one', () => {
    const saved = buildOpeningTree([
      line('Panov', '1. e4 c6 2. d4 d5 3. exd5 cxd5 4. c4'),
      line('Main Line', '1. e4 c6 2. d4 d5 3. exd5 cxd5 4. c4 Nf6 5. Nc3 e6'),
      line('Modern Defense', '1. e4 c6 2. d4 d5 3. exd5 cxd5 4. c4 Nf6 5. Nc3 Nc6'),
      line('with 6.e6', '1. e4 c6 2. d4 d5 3. exd5 cxd5 4. c4 Nf6 5. Nc3 Nc6 6. Nf3 e6'),
    ])
    const target = findPath(saved, 'with 6.e6').at(-1)!
    const from = (id: string) => lineNameFrom(saved, findPath(saved, id), target)
    expect(from('Main Line')).toBe('→ Modern Defense › with 6.e6')
    expect(from('Panov')).toBe('› Modern Defense › with 6.e6')

    // 6. Nf3 Nc6 is that line by another order, so it is a saved line and not a move
    const games = [played('t', '1. e4 c6 2. d4 d5 3. exd5 cxd5 4. c4 Nf6 5. Nc3 e6 6. Nf3 Nc6 7. c5')]
    const { moves, lines } = branchesFrom(saved, findPath(saved, 'Main Line').at(-1)!, [], games, () => positionKeyMap(games).get('t')!)
    expect(moves).toEqual([])
    expect(lines.map(entry => entry.node.opening.id)).toEqual(['with 6.e6'])
  })

  it('counts a game that left by a move and later reached a saved line in that line only', () => {
    const saved = buildOpeningTree([
      line('Panov', '1. e4 c6 2. d4 d5 3. exd5 cxd5 4. c4'),
      line('Main Line', '1. e4 c6 2. d4 d5 3. exd5 cxd5 4. c4 Nf6 5. Nc3 e6'),
      line('Be7 Bd3', '1. e4 c6 2. d4 d5 3. exd5 cxd5 4. c4 e6 5. Nc3 Nf6 6. Nf3 Be7 7. Bd3'),
    ])
    const list = [
      played('on', '1. e4 c6 2. d4 d5 3. exd5 cxd5 4. c4 Nf6 5. Nc3 e6 6. Nf3 Be7 7. Bd3 O-O'),
      played('off', '1. e4 c6 2. d4 d5 3. exd5 cxd5 4. c4 Nf6 5. Nc3 e6 6. Nf3 Be7 7. a3 O-O'),
    ]
    const keyed = positionKeyMap(list)
    const { moves, lines } = branchesFrom(saved, findPath(saved, 'Main Line').at(-1)!, [], list, game => keyed.get(game.id)!)
    expect(lines.map(entry => [entry.node.opening.id, ids(entry.games)])).toEqual([['Be7 Bd3', ['on']]])
    expect(moves.map(move => [move.moves.join(' '), ids(move.games), move.onward])).toEqual([
      ['Nf3 Be7', ['off'], 1],
    ])
  })

  it('numbers moves from where they were played', () => {
    expect(formatMoves(['Nc6', 'Nf3'], 7)).toBe('4… Nc6 5. Nf3')
  })
})

describe('opening tags', () => {
  const line = (id: string, pgn: string, extra: Record<string, unknown> = {}) =>
    normalizeOpening({ id, name: id, color: 'white', ...extra, ...parseOpening(pgn) } as unknown as Parameters<
      typeof normalizeOpening
    >[0])
  const openings = [
    line('nf6', '1. e4 c5 2. c3 d5 3. exd5 Qxd5 4. d4 Nf6'),
    line('barmen-a', '1. e4 c5 2. c3 d5 3. exd5 Qxd5 4. d4 Nf6 5. Nf3 Bg4 6. dxc5', { tags: ['barmen'] }),
    // a family from before families became tags reads forward as the tag of its name
    line('barmen-b', '1. e4 c5 2. c3 d5 3. exd5 Qxd5 4. d4 Nc6 5. Nf3 Bg4 6. dxc5', { family: 'Barmen' }),
  ]
  const tree = buildOpeningTree(openings)
  const played = (id: string, pgn: string) =>
    ({ ...game(parseOpening(pgn).moves), id, color: 'white', result: 'win' }) as GameRecord
  const games = [
    played('a', '1. e4 c5 2. c3 d5 3. exd5 Qxd5 4. d4 Nf6 5. Nf3 Bg4 6. dxc5 e6'),
    played('b', '1. e4 c5 2. c3 d5 3. exd5 Qxd5 4. d4 Nc6 5. Nf3 Bg4 6. dxc5 e6'),
    played('be2', '1. e4 c5 2. c3 d5 3. exd5 Qxd5 4. d4 Nf6 5. Nf3 Bg4 6. Be2 e6'),
  ]
  const keys = positionKeyMap(games)

  it('reads a family forward as a tag, and each line stays where the tree puts it', () => {
    expect(openings[2].tags).toEqual(['barmen'])
    expect('family' in openings[2]).toBe(false)
    expect(openingTagsInUse(openings).get('barmen')).toBe(2)
    expect(findPath(tree, 'barmen-a').map(node => node.opening.id)).toEqual(['nf6', 'barmen-a'])
  })

  it('offers only the highest tagged line of a branch, not the tagged lines under it', () => {
    const deeper = line('barmen-a-e6', '1. e4 c5 2. c3 d5 3. exd5 Qxd5 4. d4 Nf6 5. Nf3 Bg4 6. dxc5 e6', {
      tags: ['barmen'],
    })
    const nested = buildOpeningTree([...openings, deeper])
    expect(openingTagNodes(nested, ['barmen']).map(node => node.opening.id).sort()).toEqual(['barmen-a', 'barmen-b'])
  })

  it('narrows the slice to the games reaching any line carrying the tag', () => {
    const scoped = scopeGames(games, tree, keys, { ...DEFAULT_FILTERS, openingTags: ['barmen'] })
    expect(scoped.map(entry => entry.id)).toEqual(['a', 'b'])
    // and with a line as well: both have to hold
    const both = scopeGames(games, tree, keys, { ...DEFAULT_FILTERS, openingTags: ['barmen'], opening: 'barmen-a' })
    expect(both.map(entry => entry.id)).toEqual(['a'])
  })

  it('reads an old tag link in the Opening row forward into its own row', () => {
    const read = readFilters(new URLSearchParams('opening=tag%3Abarmen'))
    expect([read.opening, read.openingTags]).toEqual(['all', ['barmen']])
    expect(writeFilters(read)).toBe('?otag=barmen')
  })

  it('stores tags only when there are some', () => {
    expect(openingBody({ ...openings[1], tags: ['Barmen ', 'barmen'] }).tags).toEqual(['barmen'])
    expect('tags' in openingBody({ ...openings[0], tags: [] })).toBe(false)
  })
})
