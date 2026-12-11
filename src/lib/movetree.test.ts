import { describe, expect, it } from 'vitest'
import { mainPath, nodeAt, pathOfLine, sansAlong, treeFromMoves } from './movetree'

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
