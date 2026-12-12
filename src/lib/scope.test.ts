import { describe, expect, it } from 'vitest'
import { positionKeyMap } from './scope'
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
})
