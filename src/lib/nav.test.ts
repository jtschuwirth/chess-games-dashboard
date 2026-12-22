import { describe, expect, it } from 'vitest'
import { backTarget, readFrom, sectionOf } from './nav'

describe('nav', () => {
  it('gives a page inside a section to that section, and Home only to itself', () => {
    expect(sectionOf('/patterns/drill')?.title).toBe('Patterns')
    expect(sectionOf('/')?.title).toBe('Home')
    expect(sectionOf('/nowhere')).toBeNull()
    expect(sectionOf('/settings?tab=import')?.title).toBe('Settings')
  })

  it('refuses a way back that is not one of ours', () => {
    for (const bad of ['https://elsewhere', '//elsewhere', '/nowhere', '', null]) expect(readFrom(bad)).toBeNull()
  })

  it('hands the slice back only to the sections that read one', () => {
    const fallback = { href: '/x', label: 'X' }
    expect(backTarget('/games', fallback, '?color=white').href).toBe('/games?color=white')
    expect(backTarget('/plans/1', fallback, '?color=white').href).toBe('/plans/1')
    expect(backTarget(null, fallback)).toEqual(fallback)
  })
})
