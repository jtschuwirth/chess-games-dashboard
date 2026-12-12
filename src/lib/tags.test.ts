import { expect, it } from 'vitest'
import { UNFILED, groupTags } from './tags'

const groups = [
  { id: 'e', name: 'Endgame', tags: [{ id: 'x1', name: 'rook endgame' }, { id: 'x2', name: 'opposition' }] },
  { id: 't', name: 'Tactics', tags: [{ id: 'fork', name: 'missed a fork' }, { id: 'unused', name: 'pin' }] },
  { id: 'o', name: 'Opening', tags: [{ id: 'x3', name: 'move order' }] },
]

it('files the tags in use under their groups, in the order the list keeps', () => {
  // 'opposition' is an old review's own word for the tag now filed as x2
  expect(groupTags(['zugzwang', 'fork', 'opposition', 'x2', 'x1', 'drifted'], groups)).toEqual([
    { name: 'Endgame', tags: [{ name: 'rook endgame', ids: ['x1'] }, { name: 'opposition', ids: ['opposition', 'x2'] }] },
    { name: 'Tactics', tags: [{ name: 'missed a fork', ids: ['fork'] }] },
    { name: UNFILED, tags: [{ name: 'drifted', ids: ['drifted'] }, { name: 'zugzwang', ids: ['zugzwang'] }] },
  ])
})
