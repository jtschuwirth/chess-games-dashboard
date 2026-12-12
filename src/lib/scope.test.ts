import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_FILTERS } from './dashboard-filters'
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
