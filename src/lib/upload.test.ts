import { describe, expect, it } from 'vitest'
import { isUnnamed, parseUploads, roundOf, uploadForm, uploadPatch } from './upload'
import { formatDelta, parseDeltaInput } from './rating-change'
import type { GameRecord } from '@/types/chess'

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

describe('a tournament', () => {
  const game = (round: string, white: string) => `[Event "IRT"]
[Date "2026.11.08"]
[Round "${round}"]
[White "${white}"]
[Black "Jose Schuwirth"]
[Result "0-1"]

1. e4 c6 0-1
`
  // listed out of order, the way a study's chapters often are
  const { games } = parseUploads(game('3', 'C') + '\n' + game('1', 'A') + '\n' + game('2', 'B'), {
    side: 'detect',
    usernames: [],
  })

  it('reads the round, and a time that sorts the day by it', () => {
    expect(games.map(g => g.round)).toEqual([3, 1, 2])
    const byTime = [...games].sort((a, b) => a.playedAt - b.playedAt).map(g => g.opponent)
    expect(byTime).toEqual(['A', 'B', 'C'])
    expect(new Set(games.map(g => new Date(g.playedAt).toISOString().slice(0, 10)))).toEqual(new Set(['2026-11-08']))
  })

  it('takes a round written as 3.1 as 3, and none as none', () => {
    expect([roundOf('3.1'), roundOf('?'), roundOf('-'), roundOf(undefined)]).toEqual([3, undefined, undefined, undefined])
  })

  it('knows an opponent the PGN did not name', () => {
    expect(['?', '', 'White', 'Luis'].map(isUnnamed)).toEqual([true, true, true, false])
  })
})

describe('editing an uploaded game', () => {
  const [parsed] = parseUploads(study, { side: 'detect', usernames: [] }).games
  const game = { ...parsed, id: 'upload_x', round: 2, ratingChange: 8 } as GameRecord
  const start = uploadForm(game)

  it('starts the form from the game as it stands, and changes nothing if saved as is', () => {
    expect(start).toMatchObject({ date: '2026-01-10', round: '2', opponent: 'Mauricio Espinoza', ratingChange: '+8' })
    expect(uploadPatch(game, start).patch?.playedAt).toBe(game.playedAt)
  })

  it('places a new day and round at noon plus a minute a round', () => {
    const { patch } = uploadPatch(game, { ...start, date: '2026-02-01', round: '5' })
    expect(new Date(patch!.playedAt).toISOString()).toBe('2026-02-01T12:05:00.000Z')
  })

  it('clears the round and the rating change when emptied, and reads the clock as spoken', () => {
    const { patch } = uploadPatch(game, { ...start, round: '', ratingChange: '', clock: '90+30', userRating: '1610' })
    expect(patch).toMatchObject({ round: null, ratingChange: null, timeControl: '5400+30', timeClass: 'classical', userRating: 1610 })
  })

  it('takes a rating of 0, which is FIDE unrated, and a change with a decimal', () => {
    const { patch } = uploadPatch(game, { ...start, opponentRating: '0', userRating: '0', ratingChange: '8.2' })
    expect(patch).toMatchObject({ opponentRating: 0, userRating: 0, ratingChange: 8.2 })
    expect([parseDeltaInput('-3,4'), parseDeltaInput('−0.5'), parseDeltaInput('8.234')]).toEqual([-3.4, -0.5, undefined])
    expect([formatDelta(8.2), formatDelta(-3.4), formatDelta(12), formatDelta(8.2 + 3.4)]).toEqual(['+8.2', '−3.4', '+12', '+11.6'])
  })

  it('spells a rating list the way it already is, and clears it when emptied', () => {
    const list = (ratingList: string) => uploadPatch(game, { ...start, ratingList }, ['FIDE rapid', 'Chile']).patch?.ratingList
    expect([list(' fide  Rapid'), list('chile'), list('USCF blitz'), list(''), list('none')]).toEqual([
      'FIDE rapid', 'Chile', 'USCF blitz', null, null,
    ])
  })

  it('refuses what it cannot read and names the boxes', () => {
    const { patch, errors } = uploadPatch(game, { ...start, round: 'x', clock: 'soon', opponentRating: '-3', ratingChange: '++8' })
    expect(patch).toBeNull()
    expect(errors.sort()).toEqual(['clock', 'opponentRating', 'ratingChange', 'round'])
  })
})

