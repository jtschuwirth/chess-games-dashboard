import { expect, it } from 'vitest'
import { UNFILED, groupTags, linksOfTags, normalizeTagGroups, tagsLinkedTo, withTagLinks } from './tags'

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

it('links a tag to its write-ups, read from either end and kept through a save', () => {
  const stored = normalizeTagGroups([
    {
      id: 'e',
      name: 'Endgame',
      tags: [
        'opposition',
        { id: 'rp', name: 'R+P v R', studyIds: ['s1', 's1', 4], patternIds: ['lucena'] },
        { id: 'bare', name: 'bare', studyIds: [] },
      ],
    },
    // made first and filled later, so it has to survive a save
    { id: 'new', name: 'New group', tags: [] },
  ])
  expect(stored[0].tags).toEqual([
    { id: 'opposition', name: 'opposition' },
    { id: 'rp', name: 'R+P v R', studyIds: ['s1'], patternIds: ['lucena'] },
    { id: 'bare', name: 'bare' },
  ])
  expect(stored[1].tags).toEqual([])
  expect(linksOfTags(['rp', 'opposition', 'gone'], stored)).toEqual({ studyIds: ['s1'], patternIds: ['lucena'] })
  expect(tagsLinkedTo('studyIds', 's1', stored).map(tag => tag.id)).toEqual(['rp'])
  expect(withTagLinks(stored[0].tags[1], { studyIds: [] })).toEqual({ id: 'rp', name: 'R+P v R', patternIds: ['lucena'] })
})
