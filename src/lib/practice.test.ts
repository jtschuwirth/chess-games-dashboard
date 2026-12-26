import { describe, expect, it } from 'vitest'
import {
  checkFlag,
  adjudicate,
  claimWin,
  clockAt,
  makeMove,
  matesLoneKing,
  practiceVerdict,
  priorFens,
  resign,
  startGame,
  takeBack,
  takeBackPlies,
  type LiveGame,
} from './practice'
import { START_FEN } from './movetree'

const ROOK_UP = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'
const go = (game: LiveGame, ...moves: string[]) =>
  moves.reduce((g, m) => makeMove(g, { from: m.slice(0, 2), to: m.slice(2, 4) }, g.since), game)

describe('a practice game', () => {
  it('runs only the clock of the side to move, and adds the increment', () => {
    let game = startGame(START_FEN, 'white', '180+2', 0)
    game = makeMove(game, { from: 'e2', to: 'e4' }, 10_000)
    expect(game.clocks).toEqual({ white: 172, black: 180 })
    expect(clockAt(game, 'white', 15_000)).toBe(172)
    expect(clockAt(game, 'black', 15_000)).toBe(175)
  })

  it('is lost by whoever runs out, and drawn against a lone king', () => {
    expect(checkFlag(startGame(ROOK_UP, 'white', '60+0', 0), 59_000).over).toBeNull()
    expect(checkFlag(startGame(ROOK_UP, 'white', '60+0', 0), 60_000).over).toEqual({ result: 'loss', ending: 'time' })
    expect(checkFlag(startGame(ROOK_UP, 'black', '60+0', 0), 60_000).over?.result).toBe('win')
    expect(checkFlag(startGame('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'white', '60+0', 0), 60_000).over?.result).toBe('draw')
  })

  it('does not take a move made after the flag fell', () => {
    const late = makeMove(startGame(START_FEN, 'white', '60+5', 0), { from: 'e2', to: 'e4' }, 61_000)
    expect(late.sans).toEqual([])
    expect(late.over?.ending).toBe('time')
  })

  it('reads mate from your side, and a repetition from the whole game', () => {
    expect(go(startGame(ROOK_UP, 'white', '', 0), 'd1d8').over).toEqual({ result: 'win', ending: 'checkmate' })
    expect(go(startGame(ROOK_UP, 'black', '', 0), 'd1d8').over?.result).toBe('loss')
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8']
    expect(go(startGame(START_FEN, 'white', '', 0), ...shuffle, ...shuffle).over?.ending).toBe('repetition')
  })

  it('lets you claim a win only with enough to mate a lone king', () => {
    const mates = (white: string) => matesLoneKing(`4k3/8/8/8/8/8/8/${white} w - - 0 1`, 'white')
    expect(['Q3K3', 'R3K3', 'BB2K3', 'BN2K3'].map(mates)).toEqual([true, true, true, true])
    // two knights, bishops on one colour, a lone minor piece, and a pawn still to promote
    expect(['NN2K3', 'B1B1K3', 'B3K3', '4K3'].map(mates)).toEqual([false, false, false, false])
    expect(matesLoneKing('4k3/8/8/8/8/8/P7/4K3 w - - 0 1', 'white')).toBe(false)
    expect(matesLoneKing(ROOK_UP, 'white')).toBe(false)
    expect(matesLoneKing('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'black')).toBe(false)
  })

  it('claims on your own turn, and not after the flag fell', () => {
    const rook = startGame('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'white', '60+0', 0)
    expect(claimWin(rook, 5_000)).toMatchObject({ over: { result: 'win', ending: 'claim' }, clocks: { white: 55 } })
    expect(claimWin(rook, 60_000).over?.ending).toBe('time')
    expect(claimWin(go(rook, 'a1a7'), 0).over).toBeNull()
  })

  it('takes back to your own turn, keeping the time spent', () => {
    const start = startGame(START_FEN, 'white', '180+0', 0)
    expect(takeBackPlies(start)).toBe(0)
    const mine = makeMove(start, { from: 'e2', to: 'e4' }, 5_000)
    const back = takeBack(mine, 6_000)
    expect(back).toMatchObject({ fen: START_FEN, sans: [], tookBack: true, clocks: { white: 175, black: 179 } })
    expect(takeBack(go(start, 'e2e4', 'e7e5'), 0).sans).toEqual([])
    // Maia moved first: there is nothing of yours to take back yet
    expect(takeBackPlies(go(startGame(START_FEN, 'black', '', 0), 'e2e4'))).toBe(0)
    expect(takeBackPlies(resign(mine, 5_000))).toBe(0)
  })

  it('hands Maia the positions before this one, oldest first and not the one on the board', () => {
    const game = go(startGame(START_FEN, 'white', '', 0), 'e2e4', 'e7e5')
    const prior = priorFens(['before'], game)
    expect(prior).toHaveLength(3)
    expect(prior[0]).toBe('before')
    expect(prior).not.toContain(game.fen)
  })
})

describe('practiceVerdict', () => {
  it('calls a winning start gone level a draw, and anything gone losing a loss', () => {
    expect(practiceVerdict('winning', 'level')).toBe('draw')
    expect(practiceVerdict('better', 'worse')).toBe('draw')
    expect(practiceVerdict('winning', 'losing')).toBe('loss')
    expect(practiceVerdict('level', 'mate')).toBe('loss')
  })
  it('says nothing while the game is what it was', () => {
    expect(practiceVerdict('winning', 'better')).toBeNull()
    expect(practiceVerdict('level', 'worse')).toBeNull()
    expect(practiceVerdict('losing', 'mate')).toBeNull()
  })
})

describe('adjudicate', () => {
  it('ends the game as a draw by adjudication', () => {
    const over = adjudicate(startGame(ROOK_UP, 'white', '', 0), 'draw', 1).over
    expect(over).toEqual({ result: 'draw', ending: 'adjudication' })
  })
})
