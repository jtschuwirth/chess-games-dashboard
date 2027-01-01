import { describe, expect, it } from 'vitest'
import { emptyLine } from './pattern'
import { FIXED_PANELS, fixedSections, newStudy, studyOpeningIds, studyRecordBody, withFixedSection } from './studies'
import type { NewStudyRecord } from '@/types/chess'

const study: NewStudyRecord = {
  ...newStudy({ name: 'Isolani', description: '', createdAt: 1 }),
  format: 'fixed',
  openingIds: ['o'],
  patternIds: ['p'],
  related: [{ studyId: 's', note: 'after 7.cxd5' }],
  games: [{ gameId: 'g', ply: 21 }],
  examples: [{ ...emptyLine(), pgn: '1. e4', moves: ['e4'] }],
  body: {
    ideas: [
      { id: 'a', section: 'overview', text: 'space', patternIds: ['p'] },
      { id: 'b', section: 'plans', side: 'white', rank: 'main', text: 'd5' },
    ],
    links: [
      { url: 'https://a', title: 'a', section: 'references' },
      { url: 'https://b', title: 'b', section: 'lines' },
    ],
    alsoReaches: ['x'],
  },
}

describe('a study from before sections', () => {
  it('writes back what it was read from, whichever panel is touched', () => {
    const sorted = (body: NewStudyRecord) => ({
      ...body,
      body: {
        ...body.body,
        ideas: [...body.body.ideas].sort((x, y) => x.id.localeCompare(y.id)),
        links: [...body.body.links].sort((x, y) => x.url.localeCompare(y.url)),
      },
    })
    for (const section of fixedSections(study)) {
      expect(sorted(studyRecordBody(withFixedSection(study, section)))).toEqual(sorted(studyRecordBody(study)))
    }
    expect(fixedSections(study).map(section => section.templateId)).toEqual(FIXED_PANELS.map(panel => panel.id))
  })

  it('files a new line under the panel it was written in', () => {
    const plans = fixedSections(study).find(section => section.id === 'plans')!
    const next = withFixedSection(study, { ...plans, ideas: [...plans.ideas!, { id: 'c', section: 'overview', side: 'black', text: 'blockade' }] })
    expect(next.body.ideas.find(idea => idea.id === 'c')?.section).toBe('plans')
    expect(next.sections).toEqual([])
  })
})

it('covers the openings its sections name as well as its own', () => {
  const section = { id: 'x', templateId: 't', openingIds: ['o', 'panov'] }
  expect(studyOpeningIds({ ...study, sections: [section] })).toEqual(['o', 'panov'])
})
