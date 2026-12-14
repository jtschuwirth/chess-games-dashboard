/**
 * Which ending a position is, by what each side has left.
 *
 * An ending is named stronger side first, the way a book names it, so rook and pawn
 * against rook is one ending whichever of the two you had: `rp-r`, kings left out. Two
 * sizes of it: that, pawn for pawn, and the pieces with only the pawn difference —
 * `r-r:1` is every rook ending with one pawn more.
 */

const ORDER = 'qrbnp'
/**
 * For saying which side is the stronger and nothing else. The fractions break the ties
 * plain 9-5-3-3-1 leaves, so a bishop against a knight is named one way round only.
 */
const WORTH: Record<string, number> = { q: 9.5, r: 5.2, b: 3.1, n: 3.05, p: 1 }

/** Up to this many men besides the kings is an ending worth offering pawn for pawn. */
const FEW = 5

export interface Ending {
  /** Pawn for pawn: `rp-r`. */
  exact: string
  /** The pieces, and how many more pawns the stronger side has: `r-r:1`, `r-:-2`. */
  shape: string
  /** Whether the first side handed in is the stronger. Null when both have the same. */
  stronger: boolean | null
  /** Few enough men to be a named ending, for each of the two sizes. */
  offered: { exact: boolean; shape: boolean }
}

const worth = (side: string) => [...side].reduce((sum, piece) => sum + WORTH[piece], 0)
const pieces = (side: string) => side.replaceAll('p', '')
const pawns = (side: string) => side.length - pieces(side).length

/** Reads `mine-theirs`, each side's letters in `ORDER`, as `piecesBefore` writes them. */
export function endingOfBoard(board: string): Ending {
  const [mine = '', theirs = ''] = board.split('-')
  const stronger = mine === theirs ? null : worth(mine) >= worth(theirs)
  const [strong, weak] = stronger === false ? [theirs, mine] : [mine, theirs]
  const men = strong.length + weak.length
  return {
    exact: `${strong}-${weak}`,
    shape: `${pieces(strong)}-${pieces(weak)}:${pawns(strong) - pawns(weak)}`,
    stronger,
    offered: {
      exact: men > 0 && men <= FEW,
      shape: men > 0 && pieces(strong).length <= 1 && pieces(weak).length <= 1,
    },
  }
}

/**
 * An ending as you would write it: `RP v R`, `R+P vs R`, `R v 2P`. A king can be written
 * or left out. Null when it is not one.
 */
export function parseEnding(text: string): Ending | null {
  const sides = text.toLowerCase().split(/vs?\.?|-/)
  if (sides.length !== 2) return null

  const [mine, theirs] = sides.map(side => {
    const spelled = side
      .replace(/([1-8])\s*([qrbnp])/g, (_, count, piece) => piece.repeat(Number(count)))
      .replace(/[\s+k]/g, '')
    if (!/^[qrbnp]*$/.test(spelled) || spelled.length > 15) return null
    return [...spelled].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).join('')
  })
  if (mine === null || theirs === null || mine + theirs === '') return null
  return endingOfBoard(`${mine}-${theirs}`)
}

/** Whether a value is one of the two sizes, for reading one out of an address. */
export function isEndingKey(value: string): boolean {
  return /^q*r*b*n*p*-q*r*b*n*p*$/.test(value) || /^q*r*b*n*-q*r*b*n*:-?\d$/.test(value)
}

/** A key taken apart to be drawn: each side's pieces, and the pawns where they are a difference. */
export function endingParts(key: string): { strong: string; weak: string; pawns: number | null } {
  const [sides, difference] = key.split(':')
  const [strong, weak] = sides.split('-')
  return { strong, weak, pawns: difference === undefined ? null : Number(difference) }
}
