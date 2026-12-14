import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { fastPositionKeys } from './fast-replay'
import { chessPositionKeys, gamePositionKeys, piecesBefore } from './opening'

/** A seeded random game, which reaches the pins, promotions and lost rights real ones rarely do. */
function randomGame(seed: number): string[] {
  const chess = new Chess()
  let state = seed
  while (!chess.isGameOver() && chess.history().length < 150) {
    state = (state * 48271) % 2147483647
    const legal = chess.moves()
    chess.move(legal[state % legal.length])
  }
  return chess.history()
}

describe('the fast replay', () => {
  it('agrees with chess.js on every position', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const moves = randomGame(seed * 7919)
      expect(fastPositionKeys(moves, 999)).toEqual(chessPositionKeys(moves, 999))
    }
  }, 30000)

  it.each([
    ['castling both ways', 'e4 d5 Nf3 Nc6 Be2 Bg4 O-O Qd7 d3 O-O-O'],
    ['en passant', 'e4 a6 e5 d5 exd6 Nf6'],
    ['a pinned knight', 'd4 e6 Nc3 Bb4 Nf3 d5 Nd2 Nf6 e3 Ne4 Ncxe4'],
    ['a knight the notation leaves out because it is pinned', 'd4 e6 Nf3 Bb4+ Nc3 d5 e3 Nf6 Ng1 O-O Ne2'],
    ['a promotion that takes a rook in its corner', 'a4 b5 axb5 a6 bxa6 Bb7 axb7 Nc6 bxa8=Q'],
  ])('reads %s', (_, line) => {
    const moves = line.split(' ')
    const keys = fastPositionKeys(moves, 60)
    expect(keys).toHaveLength(moves.length)
    expect(keys).toEqual(chessPositionKeys(moves, 60))
  })

  it('says what is left on the board before each move', () => {
    // the recapture on ply 7 takes the second queen
    const moves = 'e4 e5 d4 exd4 Qxd4 Qf6 Qxf6 Nxf6 Nc3'.split(' ')
    expect(piecesBefore(moves)[7]).toBe('qrrbbnnppppppp-rrbbnnppppppp')
    expect(piecesBefore(moves)[8]).toBe('rrbbnnppppppp-rrbbnnppppppp')
  })

  it('hands a move it cannot read to chess.js, which keeps what came before it', () => {
    expect(fastPositionKeys(['e4', 'Ke4'], 60)).toBeNull()
    expect(gamePositionKeys(['e4', 'Ke4']).size).toBe(1)
  })
})
