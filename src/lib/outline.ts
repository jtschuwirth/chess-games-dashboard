/**
 * Free text with a little shape: `# ` starts a heading, `- ` a bullet, and two spaces in
 * front of a bullet put it one level down. Everything else is a line as it was typed.
 */

export interface OutlineLine {
  kind: 'heading' | 'bullet' | 'text' | 'gap'
  depth: number
  text: string
}

const BULLET = /^(\s*)([-*•]) (.*)$/
const MAX_DEPTH = 4

const depthOf = (indent: string) =>
  Math.min(MAX_DEPTH, Math.floor(indent.replace(/\t/g, '  ').length / 2))

export function parseOutline(text: string): OutlineLine[] {
  const out: OutlineLine[] = []
  for (const line of text.trim().split('\n')) {
    const bullet = BULLET.exec(line)
    const heading = /^#+ +(.*)$/.exec(line)
    if (line.trim().length === 0) {
      if (out.at(-1)?.kind !== 'gap') out.push({ kind: 'gap', depth: 0, text: '' })
    } else if (heading) out.push({ kind: 'heading', depth: 0, text: heading[1] })
    else if (bullet) out.push({ kind: 'bullet', depth: depthOf(bullet[1]), text: bullet[3] })
    else out.push({ kind: 'text', depth: depthOf(/^\s*/.exec(line)![0]), text: line.trim() })
  }
  return out
}

/** A change to a text box: what to replace, with what, and what is selected afterwards. */
export interface TextEdit {
  start: number
  end: number
  text: string
  from: number
  to: number
}

/** The whole lines a selection touches. */
function linesAt(value: string, from: number, to: number) {
  const start = value.lastIndexOf('\n', from - 1) + 1
  const next = value.indexOf('\n', to)
  const end = next === -1 ? value.length : next
  return { start, end, lines: value.slice(start, end).split('\n') }
}

/** Enter inside a bullet starts the next one, and on an empty bullet ends the list. */
export function continueBullet(value: string, caret: number): TextEdit | null {
  const { start, end, lines } = linesAt(value, caret, caret)
  const bullet = BULLET.exec(lines[0])
  if (!bullet) return null

  const prefix = `${bullet[1]}${bullet[2]} `
  if (caret < start + prefix.length) return null
  if (bullet[3].trim().length === 0) return { start, end, text: '', from: start, to: start }

  const at = caret + 1 + prefix.length
  return { start: caret, end: caret, text: `\n${prefix}`, from: at, to: at }
}

/** The same lines rewritten, with the selection kept over the text it was on. */
function rewrite(
  value: string,
  from: number,
  to: number,
  change: (line: string) => string,
): TextEdit | null {
  const { start, end, lines } = linesAt(value, from, to)
  const next = lines.map(change)
  const text = next.join('\n')
  if (text === value.slice(start, end)) return null
  return {
    start,
    end,
    text,
    from: Math.max(start, from + next[0].length - lines[0].length),
    to: Math.max(start, to + text.length - (end - start)),
  }
}

/**
 * The selected bullets one level in or out, or null where there is nowhere to go — which
 * is also what lets Tab leave the box. A bullet goes in only under one to belong to.
 */
export function indentBullets(value: string, from: number, to: number, by: 1 | -1): TextEdit | null {
  if (by === 1) {
    const { start, lines } = linesAt(value, from, to)
    const own = BULLET.exec(lines[0])
    const above = BULLET.exec(value.slice(0, Math.max(0, start - 1)).split('\n').at(-1) ?? '')
    if (!own || !above) return null
    if (depthOf(own[1]) > depthOf(above[1]) || depthOf(own[1]) === MAX_DEPTH) return null
  }
  return rewrite(value, from, to, line =>
    !BULLET.test(line) ? line : by === 1 ? `  ${line}` : line.replace(/^(\t| {1,2})/, ''),
  )
}

/** The selected lines made headings or bullets, or plain again when they all already are. */
export function toggleLines(value: string, from: number, to: number, mark: '# ' | '- '): TextEdit | null {
  const { lines } = linesAt(value, from, to)
  const written = lines.filter(line => line.trim().length > 0)
  const marked = (line: string) => (mark === '# ' ? /^#+ /.test(line) : BULLET.test(line))
  const off = written.length > 0 && written.every(marked)

  return rewrite(value, from, to, line => {
    if (line.trim().length === 0 && lines.length > 1) return line
    if (!off && marked(line)) return line
    const plain = line.replace(/^(\s*[-*•] |#+ )/, '')
    return off ? plain : mark + plain
  })
}
