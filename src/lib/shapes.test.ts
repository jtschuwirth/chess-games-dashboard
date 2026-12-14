import { describe, expect, it } from 'vitest'
import { drawAt, fromPgn, mainPath, nodeAt, shapesAt, toPgn, treeFromMoves } from './movetree'
import { parsePatternPgn } from './pattern'
import { readComment, toggleShape } from './shapes'

const FEN = '8/8/3k4/1p5p/1P1pP2P/8/4K3/8 w - - 0 1'

describe('drawings on a position', () => {
  it('go on, come off when drawn again, and change colour', () => {
    expect(toggleShape(['Ge5'], 'Gd3')).toEqual(['Ge5', 'Gd3'])
    expect(toggleShape(['Ge5', 'Gd3'], 'Ge5')).toEqual(['Gd3'])
    expect(toggleShape(['Ge5'], 'Re5')).toEqual(['Re5'])
  })

  it('survive the trip through a PGN, with a comment and without any move', () => {
    const bare = drawAt(fromPgn('', FEN), [], ['Ge5', 'Gd3', 'Re2d3'])
    expect(toPgn(bare)).toBe('{[%csl Ge5,Gd3][%cal Re2d3]}')
    expect(shapesAt(fromPgn(toPgn(bare), FEN), [])).toEqual(['Ge5', 'Gd3', 'Re2d3'])
    expect(parsePatternPgn(toPgn(bare), FEN)).toEqual([])

    // the space just typed has to come back, or the next word lands on this one
    const tree = fromPgn('1. Kd3 {the king } (1. Kd2 {[%csl Rd2]}) 1... Ke5', FEN)
    const drawn = drawAt(drawAt(tree, mainPath(tree, 1), ['Be5']), [], ['Ge5'])
    const back = fromPgn(toPgn(drawn), FEN)
    expect(nodeAt(back, mainPath(back, 1))).toMatchObject({ san: 'Kd3', comment: 'the king ', shapes: ['Be5'] })
    expect(back.children[1].shapes).toEqual(['Rd2'])
    expect(shapesAt(back, [])).toEqual(['Ge5'])
    expect(toPgn(back)).toBe(toPgn(drawn))
    expect(parsePatternPgn(toPgn(drawn), FEN)).toEqual(['Kd3', 'Ke5'])
  })

  it('are read out of a lichess study, beside the words and without the clocks', () => {
    const pgn = '[Event "x"]\n\n{ [%csl Gd4] } 1. e4 { Takes space [1] } { [%cal Ge4e5,Zz9] } { [%clk 0:10:00] } 1... e5 *'
    const tree = fromPgn(pgn)
    expect(shapesAt(tree, [])).toEqual(['Gd4'])
    expect(tree.children[0]).toMatchObject({ san: 'e4', shapes: ['Ge4e5'] })
    expect(tree.children[0].comment?.trim()).toBe('Takes space [1]')
    expect(tree.children[0].children[0].san).toBe('e5')
    expect(parsePatternPgn(pgn)).toEqual(['e4', 'e5'])
    expect(readComment('[%clk 1:00:00] ').text).toBe('')
  })

  it('leave no field behind when they are cleared', () => {
    const tree = treeFromMoves(['e4'])
    const at = mainPath(tree, 1)
    expect(drawAt(drawAt(tree, at, ['Ge4']), at, [])).toEqual(tree)
  })
})
