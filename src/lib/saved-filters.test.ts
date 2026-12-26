import { describe, expect, it } from 'vitest'
import { DEFAULT_FILTERS, readFilters, writeFilters } from './dashboard-filters'
import { NO_MISTAKE_FILTER, readMoveFilter, writeMoveFilter } from './mistakes'
import { filterQuery, normalizeSavedFilters, sameFilters, updatedQuery } from './saved-filters'
import { movedToPractice, trainingOf } from './training'

describe('saved filters', () => {
  it('gives back the games and the moves it was saved from', () => {
    const games = { ...DEFAULT_FILTERS, since: '6m' as const, color: 'black' as const }
    const moves = { ...NO_MISTAKE_FILTER, marks: ['??'], breadth: ['sharp' as const], reviewed: 'no' as const, board: ['r', '-q'] }
    const saved = filterQuery(`${writeFilters(games)}&${new URLSearchParams(writeMoveFilter(moves))}&from=%2Fgames&start=1`)
    const params = new URLSearchParams(saved)
    expect(readFilters(params)).toEqual(games)
    expect(readMoveFilter(params)).toEqual(moves)
    expect(params.has('from') || params.has('start')).toBe(false)
  })

  it('knows a set whatever order it was picked in, and what a page cannot show', () => {
    expect(sameFilters('mark=??,?&since=6m', 'since=6m&mark=?,??')).toBe(true)
    expect(sameFilters('mark=??', 'mark=??&record=missed')).toBe(false)
    expect(sameFilters('mark=??', 'mark=??&record=missed', ['record'])).toBe(true)
    // updating it from that page must not lose the half it never showed
    expect(sameFilters(updatedQuery('mark=?', 'mark=??&record=missed', ['record']), 'mark=?&record=missed')).toBe(true)
  })

  it('drops an entry that is not one', () => {
    expect(normalizeSavedFilters([{ id: 'a', name: ' Sharp ', query: 'mark=??&game=x' }, { id: 'b', name: ' ', query: '' }, null])).toEqual([
      { id: 'a', name: 'Sharp', query: 'mark=%3F%3F' },
    ])
    expect(normalizeSavedFilters(undefined)).toEqual([])
  })
})

describe('the parts of Practice', () => {
  it('reads an old address of a pattern drill forward', () => {
    const asked = { pattern: ['a', 'b'], tag: 'rook', from: '/patterns/a' }
    const read = (part: 'play' | 'internalise') => new URL(movedToPractice(part, asked), 'http://x').searchParams
    const internalise = read('internalise')
    expect(trainingOf(internalise)).toBe('internalise')
    expect(internalise.getAll('pattern')).toEqual(['a', 'b'])
    expect(internalise.get('ptag')).toBe('rook')
    expect(internalise.get('tag')).toBeNull()
    expect(internalise.get('start')).toBe('1')
    // a drill is a position and not a pattern, so the old link must not start all of them
    const play = read('play')
    expect(trainingOf(play)).toBe('play')
    expect(play.get('ptag')).toBe('rook')
    expect(play.has('pattern') || play.has('start')).toBe(false)
    expect(trainingOf(new URLSearchParams('drill=nothing'))).toBe('games')
  })
})
