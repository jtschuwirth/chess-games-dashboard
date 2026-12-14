import { describe, expect, it } from 'vitest'
import { emptySection, normalizeSectionTemplate, normalizeStudySection, sectionCount, studySectionBody } from './study-sections'

const stored = (kind: string, title: string, hint: string) =>
  normalizeSectionTemplate({ id: 't', kind, title, hint, createdAt: 1 })!

describe('the sections of a study', () => {
  it('reads the old opening-only wording as the new one, and leaves your own alone', () => {
    const was = 'Another study this one runs into — say which line gets there.'
    expect(stored('studies', 'Leads into', was).title).toBe('Related studies')
    expect(stored('studies', 'Leads into', was).hint).not.toContain('line')
    expect(stored('studies', 'Endings it reaches', 'mine')).toMatchObject({ title: 'Endings it reaches', hint: 'mine' })
    expect(stored('prose', 'Leads into', 'x').title).toBe('Leads into')
  })

  it('keeps the linked exercise sheets through a save and a read', () => {
    const section = { ...emptySection(stored('exercises', 'Exercises', '')), guideIds: ['a', 'b', 'a'] }
    const read = normalizeStudySection(studySectionBody(section), 0)!
    expect(read.guideIds).toEqual(['a', 'b'])
    expect(sectionCount(read)).toBe(2)
  })
})
