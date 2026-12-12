import { describe, expect, it } from 'vitest'
import { branchLine } from './game-tree'
import { addLine, mainPath, nodeAt, pathOfLine, sansAlong, treeFromMoves } from './movetree'

describe('where the board stands, across a rebuilt tree', () => {
  const moves = ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5']

  it('is lost when held as node ids, and kept when held as moves', () => {
    const before = treeFromMoves(moves)
    const at = mainPath(before, 4)
    // saving the review replaces the game, and the tree is built again with fresh ids
    const after = treeFromMoves(moves)

    expect(nodeAt(after, at)).toBeFalsy()
    const kept = pathOfLine(after, sansAlong(before, at))
    expect(kept && nodeAt(after, kept)?.san).toBe('d5')
  })
})

describe('a variation read as a line for the review', () => {
  const moves = ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5']

  it('starts at the game move it replaces and runs to its end', () => {
    const game = treeFromMoves(moves)
    const { tree, path } = addLine(game, mainPath(game, 4), ['Nc3', 'dxe4', 'Nxe4'])
    const line = { ply: 4, line: ['Nc3', 'dxe4', 'Nxe4'] }
    expect(branchLine(tree, path, moves.length)).toEqual(line)
    expect(branchLine(tree, path.slice(0, 5), moves.length)).toEqual(line)
    expect(branchLine(tree, mainPath(tree, 5), moves.length)).toBeNull()
  })
})
