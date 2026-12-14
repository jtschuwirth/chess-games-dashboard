/**
 * Circles and arrows drawn on a position, each written the way a PGN writes one: the colour
 * and one square for a circle (`Ge5`), or two for an arrow (`Gd4e5`). Lichess and chess.com
 * read and write the same, so a drawing survives a paste in either direction.
 */
export type Shape = string

/** Lichess's own four. */
export const SHAPE_COLOR: Record<string, string> = {
  G: '#15781b',
  R: '#a32020',
  B: '#003088',
  Y: '#e68f00',
}

const SHAPE = /^[GRBY][a-h][1-8]([a-h][1-8])?$/

/** Lichess's keys: plain is green, Shift or Ctrl red, Alt blue, and both yellow. */
export function shapeColor(keys: {
  shiftKey: boolean
  ctrlKey: boolean
  altKey: boolean
  metaKey: boolean
}): string {
  const red = keys.shiftKey || keys.ctrlKey
  const blue = keys.altKey || keys.metaKey
  return red && blue ? 'Y' : red ? 'R' : blue ? 'B' : 'G'
}

/** Drawing the same thing again takes it off; in another colour it recolours it. */
export function toggleShape(shapes: Shape[], shape: Shape): Shape[] {
  const rest = shapes.filter(one => one.slice(1) !== shape.slice(1))
  return shapes.includes(shape) ? rest : [...rest, shape]
}

/** `[%csl Ge5][%cal Gd4e5]`, or nothing. */
export function shapesToPgn(shapes: Shape[] = []): string {
  const group = (tag: string, list: Shape[]) => (list.length > 0 ? `[%${tag} ${list.join(',')}]` : '')
  return (
    group('csl', shapes.filter(one => one.length === 3)) +
    group('cal', shapes.filter(one => one.length === 5))
  )
}

/**
 * A PGN comment split into what it draws and what it says. Other commands, a clock or an
 * evaluation, are dropped. The text keeps its spaces: it is read back on every keystroke.
 */
export function readComment(raw: string): { shapes: Shape[]; text: string } {
  const shapes = [...raw.matchAll(/\[%c[sa]l\s+([^\]]*)\]/g)]
    .flatMap(found => found[1].split(','))
    .map(one => one.trim())
    .filter(one => SHAPE.test(one))
  return { shapes: [...new Set(shapes)], text: raw.replace(/\[%[^\]]*\] ?/g, '') }
}
