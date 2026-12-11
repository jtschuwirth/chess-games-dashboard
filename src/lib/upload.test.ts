import { describe, expect, it } from 'vitest'
import { parseUploads } from './upload'

// The shapes a lichess study export carries, each of which once cost a whole game
const study = `[Event "Reviews - Classicals OTB: IRT Sub 1800"]
[Date "2026.03.30"]
[Result "*"]
[ChapterName "IRT Sub 1800"]
[Orientation "black"]

 *


[Event "IRT"]
[Date "2026.01.10"]
[White "Mauricio Espinoza"]
[Black "Jose Schuwirth"]
[Result "0-1"]
[WhiteElo "1535"]
[Orientation "black"]

1. e4 c6 2. Nf3 d5 { I did not consider e5 } { [%csl Gd5][%cal Gd4d5] } 3. exd5 (3. e5 Bg4) 3... cxd5 0-1


[Event "IRT"]
[Date "????.??.??"]
[UTCDate "2026.11.08"]
[White "Jose Schuwirth"]
[Black "Luis Gutierrez"]
[Result "1/2-1/2"]
[Orientation "white"]

1. e4 e5 2. Nf3 Nc6 { 1/2-1/2 } 0.5-0.5
`

describe('a lichess study export', () => {
  const { games } = parseUploads(study, { side: 'detect', usernames: ['jtschuwirth'] })

  it('reads every chapter with moves and skips the empty one', () => {
    expect(games.map(game => game.moves.length)).toEqual([6, 4])
  })

  it('stores the game as played: no comments, no arrows, no sublines', () => {
    expect(games[0].moves).toEqual(['e4', 'c6', 'Nf3', 'd5', 'exd5', 'cxd5'])
    const stored = JSON.stringify(games[0])
    for (const trace of ['consider', '%cal', '%csl', 'Bg4']) expect(stored).not.toContain(trace)
  })

  it('takes your side from the way the study is turned when no username matches', () => {
    expect(games.map(game => [game.color, game.opponent, game.result])).toEqual([
      ['black', 'Mauricio Espinoza', 'win'],
      ['white', 'Luis Gutierrez', 'draw'],
    ])
    expect(games[0].opponentRating).toBe(1535)
  })

  it('takes the name in most of the games as you, ahead of the way the board was turned', () => {
    const turned = study.replace('[Orientation "white"]', '[Orientation "black"]')
    const { games: again } = parseUploads(turned, { side: 'detect', usernames: [] })
    expect(again.map(game => game.color)).toEqual(['black', 'white'])
  })

  it('dates a game with an unknown Date by its UTCDate, not by today', () => {
    expect(new Date(games[1].playedAt).toISOString().slice(0, 10)).toBe('2026-11-08')
  })
})
