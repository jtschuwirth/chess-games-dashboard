import { describe, expect, it } from 'vitest'
import { emptySection, normalizeSectionTemplate, normalizeStudySection, proseText, sectionCount, studySectionBody, withProse } from './study-sections'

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

  it('reads the old boxes as one text, and drops them once it is edited', () => {
    const idea = (id: string, text: string) => ({ id, section: 'overview' as const, text })
    const section = { id: 's', templateId: 't', ideas: [idea('a', 'General'), idea('b', 'Kings\n- Opposition'), idea('c', ' ')] }
    expect(proseText(section)).toBe('- General\n- Kings\n  - Opposition')
    const edited = normalizeStudySection(studySectionBody(withProse(section, '# New')), 0)!
    expect(edited).toEqual({ id: 's', templateId: 't', note: '# New' })
    expect(proseText(edited)).toBe('# New')
  })

  it('keeps the name a study gives a section, and stores none when it is cleared', () => {
    const named = { id: 's', templateId: 't', title: ' Zugzwang ', boards: [] }
    expect(normalizeStudySection(studySectionBody(named), 0)!.title).toBe('Zugzwang')
    expect(studySectionBody({ ...named, title: ' ' })).not.toHaveProperty('title')
  })

  it('keeps the linked exercise sheets through a save and a read', () => {
    const section = { ...emptySection(stored('exercises', 'Exercises', '')), guideIds: ['a', 'b', 'a'] }
    const read = normalizeStudySection(studySectionBody(section), 0)!
    expect(read.guideIds).toEqual(['a', 'b'])
    expect(sectionCount(read)).toBe(2)
  })
})
