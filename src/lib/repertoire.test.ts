import { describe, expect, it } from 'vitest'
import { gamePositionKeys } from './opening'
import {
  START_KEY,
  addLine,
  addTree,
  bookFrom,
  countMoves,
  exitsBy,
  keysAlong,
  lineTo,
  lineTree,
  listedAt,
  linesTo,
  mainFrom,
  packBook,
  openingsMet,
  readGame,
  readPgn,
  recentExits,
  removeMove,
  repertoireHref,
  runsOf,
  savedLine,
  setNote,
  tallyBook,
  tallyLine,
  toggleLink,
  unpackBook,
  unsavedIn,
  type Book,
  type BookReading,
} from './repertoire'
import type { Color, GameRecord, OpeningLine } from '@/types/chess'

const book = (pgn: string): Book => readPgn(pgn).trees.reduce(addTree, {} as Book)
const sans = (line: string) => line.split(' ')
const endOf = (line: string) => keysAlong(sans(line)).at(-1)!
const read = (from: Book, color: Color, line: string) =>
  readGame(from, { color, moves: sans(line) }, gamePositionKeys(sans(line)))

const CARO = '1. e4 c6 2. d4 d5 3. e5 (3. Nc3 dxe4 4. Nxe4 Bf5) 3... Bf5 {Before e6} 4. Nf3 e6'

describe('getting lines in', () => {
  it('keeps variations and comments, and merges the games of one paste', () => {
    const paste = `[Event "One"]\n\n${CARO} *\n\n[Event "Two"]\n\n1. e4 c6 2. d4 d5 3. exd5 cxd5 {Exchange} *`
    const merged = book(paste)
    expect(countMoves(merged)).toBe(8 + 4 + 2)
    expect(Object.keys(merged[endOf('e4 c6 d4 d5')].moves)).toEqual(['e5', 'Nc3', 'exd5'])
    expect(merged[endOf('e4 c6 d4 d5 e5 Bf5')].comment).toBe('Before e6')
    expect(merged[endOf('e4 c6 d4 d5 exd5 cxd5')].comment).toBe('Exchange')
  })

  it('reads bare lines one under the other, and not a numbered list in a comment', () => {
    expect(countMoves(book('1. e4 e5\n1. d4 d5'))).toBe(4)
    expect(readPgn('1. e4 {Plans:\n1. push\n2. wait} e5 2. Nf3').trees).toHaveLength(1)
  })

  it('says what it could not read and what it left out', () => {
    const result = readPgn('[FEN "4k3/8/8/8/8/8/8/4K2R w K - 0 1"]\n\n1. O-O *\n\n[Event "b"]\n\n1. e4 e5 2. Ke3 Nc6')
    expect(result).toMatchObject({ setUp: 1, bad: ['Ke3'] })
    expect(result.trees).toHaveLength(1)
  })

  it('pasting the same thing twice changes nothing', () => {
    const once = book(CARO)
    expect(readPgn(CARO).trees.reduce(addTree, once)).toEqual(once)
  })

  it('leaves the book it was given alone', () => {
    const before = book('1. e4 c6')
    const copy = structuredClone(before)
    addLine(before, sans('e4 c6 d4'))
    readPgn('1. e4 {Mine} e5').trees.reduce(addTree, before)
    removeMove(before, START_KEY, 'e4')
    expect(before).toEqual(copy)
  })
})

describe('transpositions', () => {
  const both = addLine(addLine({}, sans('d4 Nf6 c4 e6 Nc3 Bb4')), sans('c4 Nf6 Nc3 e6 d4'))

  it('meet at one position, with what is prepared there', () => {
    expect(mainFrom(both, endOf('c4 Nf6 Nc3 e6 d4'))).toEqual(['Bb4'])
    const second = runsOf(both)[1]
    expect(second.line).toEqual(sans('c4 Nf6 Nc3 e6 d4'))
    expect(second.transposes).toBe(true)
  })

  it('keep a position another order still reaches when one is removed', () => {
    const left = removeMove(both, START_KEY, 'd4')
    expect(lineTo(left, endOf('d4 Nf6 c4 e6 Nc3 Bb4'))).toEqual(sans('c4 Nf6 Nc3 e6 d4 Bb4'))
    expect(countMoves(left)).toBe(6)
  })

  it('are opened by moves that are saved', () => {
    const one = addLine({}, sans('d4 Nf6 c4 e6 Nc3 Bb4'))
    expect(savedLine(one, sans('c4 Nf6 Nc3 e6 d4'))).toEqual(sans('d4 Nf6 c4 e6 Nc3'))
    expect(savedLine(both, sans('c4 Nf6 Nc3 e6 d4'))).toEqual(sans('c4 Nf6 Nc3 e6 d4'))
    expect(savedLine(one, sans('e4 e5'))).toEqual(sans('e4 e5'))
  })

  it('keep their place in the list past where they meet', () => {
    const runs = runsOf(both)
    expect(listedAt(runs, sans('c4 Nf6 Nc3 e6 d4'))).toEqual(sans('c4 Nf6 Nc3 e6 d4'))
    expect(listedAt(runs, sans('c4 Nf6 Nc3 e6 d4 Bb4'))).toEqual(sans('d4 Nf6 c4 e6 Nc3 Bb4'))
    expect(listedAt(runs, sans('e4'))).toEqual(['e4'])
    expect(listedAt(runs, [])).toEqual([])
  })

  it('do not go round for ever', () => {
    const round = addLine({}, sans('Nf3 Nf6 Ng1 Ng8 e4'))
    expect(mainFrom(round, START_KEY)).toEqual(sans('Nf3 Nf6 Ng1 Ng8'))
    expect(runsOf(round).map(run => run.line.length)).toEqual([4, 1])
  })
})

describe('removing', () => {
  it('takes the move and everything after it, and nothing beside it', () => {
    const left = removeMove(book(CARO), endOf('e4 c6 d4 d5'), 'e5')
    expect(countMoves(left)).toBe(4 + 4)
    expect(left[endOf('e4 c6 d4 d5 e5')]).toBeUndefined()
    expect(mainFrom(left, START_KEY)).toEqual(sans('e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5'))
  })

  it('of the first move leaves an empty book', () => {
    expect(removeMove(book(CARO), START_KEY, 'e4')).toEqual({})
  })
})

describe('a game against the book', () => {
  const caro = book(CARO)

  it('you left it', () => {
    expect(read(caro, 'black', 'e4 c6 d4 d5 e5 c5 dxc5')).toMatchObject({
      moves: 2,
      exit: 'you',
      ply: 5,
      prepared: ['Bf5'],
    })
  })

  it('they played something with no answer', () => {
    expect(read(caro, 'black', 'e4 c6 d4 d5 f3 e6')).toMatchObject({ moves: 2, exit: 'them', ply: 4, prepared: ['e5', 'Nc3'] })
  })

  it('the line ended, or the game did', () => {
    expect(read(caro, 'black', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5')).toMatchObject({ moves: 4, exit: 'ended', prepared: [] })
    expect(read(caro, 'black', 'e4 c6 d4')).toMatchObject({ moves: 1, exit: 'whole' })
  })

  it('getting there by another order is not leaving it', () => {
    expect(read(caro, 'black', 'd4 c6 e4 d5 e5 Bf5 h4')).toMatchObject({ moves: 3, exit: 'them', ply: 6 })
  })

  it('a part of the game with no repertoire is not counted', () => {
    expect(read(caro, 'black', 'd4 Nf6 c4')).toBeNull()
    expect(read(caro, 'white', 'd4 d5')).toBeNull()
    expect(read({}, 'black', 'e4 c6')).toBeNull()
    expect(read(caro, 'black', 'Nf3 Nf6 Ng1 Ng8 d4 d5')).toBeNull()
    expect(read(caro, 'black', 'e4 e5')).toMatchObject({ moves: 0, exit: 'you', prepared: ['c6'] })
  })

  it('adds up, out of the games that entered it', () => {
    const games = ['e4 e5', 'e4 e5 Nf3', 'e4 c6 d4 d5 f3', 'd4 d5'].map(
      (line, i) => ({ id: String(i), color: 'black', moves: sans(line) }) as GameRecord,
    )
    const readings = new Map<string, BookReading>()
    for (const game of games) {
      const reading = readGame(caro, game, gamePositionKeys(game.moves))
      if (reading) readings.set(game.id, reading)
    }
    expect(tallyLine(tallyBook(readings.values()))).toBe('0.7 book moves, you left 67%')
    expect(tallyLine(tallyBook([]))).toBe('')
    expect(countMoves(bookFrom(caro, endOf('e4 c6 d4 d5 e5')))).toBe(3)
    expect(tallyBook(games.map(game => readings.get(game.id)))).toEqual({
      games: 3,
      average: 0.7,
      exits: { you: 2, them: 1, ended: 0, whole: 0 },
    })
    const [group] = exitsBy(caro, games, readings, 'you')
    expect(group).toMatchObject({ line: ['e4', 'e5'], prepared: ['c6'] })
    expect(group.games).toHaveLength(2)
  })

  it('lists where a transposed game left by the order you have saved', () => {
    const game = { id: '1', color: 'black', moves: sans('d4 c6 e4 d5 e5 c5') } as GameRecord
    const readings = new Map([['1', read(caro, 'black', game.moves.join(' '))!]])
    expect(exitsBy(caro, [game], readings, 'you')[0].line).toEqual(sans('e4 c6 d4 d5 e5 c5'))
  })
})

it('lists where both colours were left lately, the latest first and the same move once', () => {
  const repertoire = { white: book('1. e4 e5 2. Nf3'), black: book(CARO) }
  const games = [
    { id: 'a', color: 'black', playedAt: 1, moves: sans('e4 e5') },
    { id: 'b', color: 'white', playedAt: 2, moves: sans('e4 c5') },
    { id: 'c', color: 'black', playedAt: 3, moves: sans('e4 e5') },
    { id: 'd', color: 'white', playedAt: 4, moves: sans('e4 e5 Nf3 Nc6') },
  ] as GameRecord[]
  const readings = new Map(
    games.map(game => [game.id, readGame(repertoire[game.color], game, gamePositionKeys(game.moves))!]),
  )
  const found = recentExits(repertoire, games, readings)
  expect(found.map(one => [one.color, one.exit, one.line.join(' '), one.games.map(game => game.id).join()])).toEqual([
    ['black', 'you', 'e4 e5', 'c,a'],
    ['white', 'them', 'e4 c5', 'b'],
  ])

  // only what is written on that move, in the latest game, takes your own slip off
  const noted = (id: string, ply: number) =>
    recentExits(
      repertoire,
      games.map(game => (game.id === id ? { ...game, review: { mistakes: [], notes: '', moveNotes: [{ ply }] } } : game)) as GameRecord[],
      readings,
    ).map(one => one.exit)
  expect(noted('c', 1)).toEqual(['them'])
  expect(noted('c', 0)).toEqual(['you', 'them'])
  expect(noted('a', 1)).toEqual(['you', 'them'])
  expect(noted('b', 1)).toEqual(['you', 'them'])
})

describe('comments and links', () => {
  const key = endOf('e4 c6 d4')

  it('sit on the position, and come back on the board', () => {
    const written = setNote(book(CARO), key, { comment: 'The centre' })
    expect(lineTree(written, sans('e4 c6 d4')).children[0].children[0].children[0].comment).toBe('The centre')
    expect(setNote(written, key, { comment: ' ' })[key].comment).toBeUndefined()
    expect(setNote(written, 'nowhere', { comment: 'x' })).toBe(written)
  })

  it('carry the arrows drawn with them, the start included', () => {
    const written = setNote(book(CARO), key, { comment: 'The centre', shapes: ['Gd4d5', 'Re4'] })
    const drawn = setNote(written, START_KEY, { shapes: ['Ge2e4'] })
    const tree = lineTree(unpackBook(packBook(drawn)), sans('e4 c6 d4'))
    expect(tree.shapes).toEqual(['Ge2e4'])
    expect(tree.children[0].children[0].children[0].shapes).toEqual(['Gd4d5', 'Re4'])
    expect(setNote(written, key, { shapes: [] })[key]).toEqual({ ...book(CARO)[key], comment: 'The centre' })
    expect(book('{[%cal Ge2e4]} 1. e4 {[%csl Re4] Mine} e5')).toMatchObject({
      [START_KEY]: { shapes: ['Ge2e4'] },
      [endOf('e4')]: { shapes: ['Re4'], comment: 'Mine' },
    })
  })

  it('say which part of them is not saved', () => {
    const position = { moves: {}, comment: 'Mine', shapes: ['Gd4d5', 'Re4'] }
    expect(unsavedIn(position, { comment: 'Mine ', shapes: ['Re4', 'Gd4d5'] })).toEqual([])
    expect(unsavedIn(position, { comment: '', shapes: [] })).toEqual(['comment', 'shapes'])
    expect(unsavedIn(position, {})).toEqual([])
    expect(unsavedIn(undefined, { comment: '', shapes: ['Re4'] })).toEqual(['shapes'])
  })

  it('are found from the other end, by what was linked or by position', () => {
    const linked = toggleLink(book(CARO), key, 'patternIds', 'p1')
    expect(linesTo(linked, (_, at) => Boolean(at.patternIds?.includes('p1')))).toEqual([sans('e4 c6 d4')])
    expect(linesTo(linked, at => at === endOf('e4 c6') || at === START_KEY)).toEqual([sans('e4 c6')])
    expect(toggleLink(linked, key, 'patternIds', 'p1')).toEqual(book(CARO))
  })

  it('know which saved openings a line went through, by any order and for its own colour', () => {
    const opening = (name: string, color: string, line: string) => ({ name, color, keys: [endOf(line)] }) as OpeningLine
    const saved = [
      opening('Advance', 'black', 'e4 c6 d4 d5 e5'),
      opening('Caro', 'any', 'e4 c6 d4'),
      opening('Mine', 'white', 'e4 c6'),
      opening('Other', 'black', 'e4 e5'),
    ]
    const met = openingsMet(saved, 'black', keysAlong(sans('d4 c6 e4 d5 e5 Bf5')))
    expect(met.map(one => one.name)).toEqual(['Caro', 'Advance'])
  })
})

it('travels as one string, with the moves in order', () => {
  const caro = book(CARO)
  expect(unpackBook(packBook(caro))).toEqual(caro)
  expect(Object.keys(unpackBook(packBook(caro))[endOf('e4 c6 d4 d5')].moves)).toEqual(['e5', 'Nc3'])
  expect(unpackBook(undefined)).toEqual({})
  expect(new URL(repertoireHref('black', ['e4', 'Nf6+']), 'https://x').searchParams.get('line')).toBe('e4,Nf6+')
  expect(repertoireHref('black', [], '?tc=180%2B2')).toBe('/openings/repertoire?tc=180%2B2&color=black')
})
