import { describe, expect, it } from 'vitest'
import { continueBullet, indentBullets, parseOutline, toggleLines, type TextEdit } from './outline'

/** `|` is the caret, or the two ends of a selection. */
function run(marked: string, act: (value: string, from: number, to: number) => TextEdit | null) {
  const value = marked.replaceAll('|', '')
  const from = marked.indexOf('|')
  const edit = act(value, from, Math.max(from, marked.lastIndexOf('|') - 1))
  if (!edit) return null
  const next = value.slice(0, edit.start) + edit.text + value.slice(edit.end)
  const caret = next.slice(0, edit.from) + '|' + next.slice(edit.from)
  return edit.from === edit.to ? caret : caret.slice(0, edit.to + 1) + '|' + caret.slice(edit.to + 1)
}

describe('an outline', () => {
  it('reads headings, nested bullets and plain lines, and keeps a chess line as it is', () => {
    expect(parseOutline('# Kings\nIntro\n\n\n- Opposition\n  - Distant\n1. e4 e5 2. Qh5#\n-5 is bad')).toEqual([
      { kind: 'heading', depth: 0, text: 'Kings' },
      { kind: 'text', depth: 0, text: 'Intro' },
      { kind: 'gap', depth: 0, text: '' },
      { kind: 'bullet', depth: 0, text: 'Opposition' },
      { kind: 'bullet', depth: 1, text: 'Distant' },
      { kind: 'text', depth: 0, text: '1. e4 e5 2. Qh5#' },
      { kind: 'text', depth: 0, text: '-5 is bad' },
    ])
  })

  it('carries a list on with Enter, and ends it on an empty bullet', () => {
    expect(run('- a\n  - b|', continueBullet)).toBe('- a\n  - b\n  - |')
    expect(run('- a|b', continueBullet)).toBe('- a\n- |b')
    expect(run('- a\n- |', continueBullet)).toBe('- a\n|')
    expect(run('plain|', continueBullet)).toBeNull()
    expect(run('|- a', continueBullet)).toBeNull()
  })

  it('moves bullets in only under another, and says when there is nowhere to go', () => {
    const into = (text: string) => run(text, (v, a, b) => indentBullets(v, a, b, 1))
    const out = (text: string) => run(text, (v, a, b) => indentBullets(v, a, b, -1))
    expect(into('- a\n- b|')).toBe('- a\n  - b|')
    expect(into('- a\n  - b|')).toBeNull()
    expect(into('- a|')).toBeNull()
    expect(into('- a\n- |b\n- c|')).toBe('- a\n  - |b\n  - c|')
    expect(out('- a\n  - b|')).toBe('- a\n- b|')
    expect(out('- a|')).toBeNull()
  })

  it('turns lines into a heading or bullets and back', () => {
    const list = (text: string) => run(text, (v, a, b) => toggleLines(v, a, b, '- '))
    const head = (text: string) => run(text, (v, a, b) => toggleLines(v, a, b, '# '))
    expect(list('|')).toBe('- |')
    expect(list('|a\nb|')).toBe('- |a\n- b|')
    expect(list('- a|')).toBe('a|')
    expect(head('- a|')).toBe('# a|')
    expect(head('# a|')).toBe('a|')
  })
})
