/**
 * The positions a game passes through, without a chess engine's legality checks.
 *
 * chess.js generates every legal move to read one move of notation and writes two FENs
 * for each it plays, which over 1,794 games held the page for five to nine seconds. A
 * stored game came from a site or from chess.js itself, so its moves are known to be
 * legal and only *which piece* moved has to be found. Anything it cannot read for certain
 * returns null and the caller asks chess.js, which is still the authority; the tests hold
 * the two against each other.
 */
const SAN = /^([KQRBN])?([a-h])?([1-8])?x?([a-h][1-8])(?:=([QRBN]))?[+#]?$/

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const EVERY = [...DIAGONAL, ...STRAIGHT]
const STEPS: Record<string, { by: number[][]; slides: boolean }> = {
  N: { by: KNIGHT, slides: false },
  K: { by: EVERY, slides: false },
  B: { by: DIAGONAL, slides: true },
  R: { by: STRAIGHT, slides: true },
  Q: { by: EVERY, slides: true },
}

/** Squares run 0 (a8) to 63 (h1), the order a FEN is written in. */
const at = (file: number, rank: number) => (file < 0 || file > 7 || rank < 0 || rank > 7 ? -1 : rank * 8 + file)

/** Where `piece` stands that can reach `to`, walking outwards from it. */
function sources(board: string[], to: number, kind: string, piece: string): number[] {
  const { by, slides } = STEPS[kind]
  const found: number[] = []
  for (const [df, dr] of by) {
    let file = (to & 7) + df
    let rank = (to >> 3) + dr
    for (let square = at(file, rank); square !== -1; square = at(file, rank)) {
      if (board[square] === piece) found.push(square)
      if (!slides || board[square] !== '') break
      file += df
      rank += dr
    }
  }
  return found
}

/** Whether this side's king is attacked, which is what rules out a pinned candidate. */
function inCheck(board: string[], white: boolean): boolean {
  const king = board.indexOf(white ? 'K' : 'k')
  for (const kind of 'NBRQK') {
    if (sources(board, king, kind, white ? kind.toLowerCase() : kind).length > 0) return true
  }
  const rank = (king >> 3) + (white ? -1 : 1)
  return [-1, 1].some(df => board[at((king & 7) + df, rank)] === (white ? 'p' : 'P'))
}

function placement(board: string[]): string {
  let out = ''
  for (let rank = 0; rank < 8; rank++) {
    if (rank > 0) out += '/'
    let empty = 0
    for (let square = rank * 8; square < rank * 8 + 8; square++) {
      if (board[square] === '') {
        empty++
        continue
      }
      if (empty > 0) out += empty
      empty = 0
      out += board[square]
    }
    if (empty > 0) out += empty
  }
  return out
}

/** The corner or king square whose loss costs each castling right. */
const RIGHTS: Record<number, string> = { 63: 'K', 56: 'Q', 60: 'KQ', 7: 'k', 0: 'q', 4: 'kq' }

/**
 * `positionKey` after each of the first `limit` moves, or null when a move does not read.
 */
export function fastPositionKeys(moves: string[], limit: number): string[] | null {
  const board = [...'rnbqkbnrpppppppp', ...Array<string>(32).fill(''), ...'PPPPPPPPRNBQKBNR']
  let castling = 'KQkq'
  const keys: string[] = []

  const move = (from: number, to: number, piece = board[from]) => {
    for (const lost of (RIGHTS[from] ?? '') + (RIGHTS[to] ?? '')) castling = castling.replace(lost, '')
    board[from] = ''
    board[to] = piece
  }

  for (let ply = 0; ply < Math.min(moves.length, limit); ply++) {
    const white = ply % 2 === 0
    const san = moves[ply]

    if (san.startsWith('O-O')) {
      const king = white ? 60 : 4
      const long = san.startsWith('O-O-O')
      if (board[king] !== (white ? 'K' : 'k')) return null
      move(king, long ? king - 2 : king + 2)
      move(long ? king - 4 : king + 3, long ? king - 1 : king + 1)
    } else {
      const read = SAN.exec(san)
      if (!read) return null
      const [, kind, fromFile, fromRank, target, promoted] = read
      const file = target.charCodeAt(0) - 97
      const rank = 8 - Number(target[1])
      const to = at(file, rank)

      if (!kind) {
        const pawn = white ? 'P' : 'p'
        const back = white ? 1 : -1
        let from = at(fromFile ? fromFile.charCodeAt(0) - 97 : file, rank + back)
        if (fromFile) {
          // en passant: the square captured on is empty and the pawn taken is beside it
          if (board[to] === '') board[at(file, rank + back)] = ''
        } else if (board[from] === '') {
          from = at(file, rank + 2 * back)
        }
        if (board[from] !== pawn) return null
        move(from, to, promoted ? (white ? promoted : promoted.toLowerCase()) : pawn)
      } else {
        const piece = white ? kind : kind.toLowerCase()
        let from = sources(board, to, kind, piece).filter(
          square =>
            (!fromFile || (square & 7) === fromFile.charCodeAt(0) - 97) &&
            (!fromRank || 8 - (square >> 3) === Number(fromRank)),
        )
        // two could get there and the notation names neither, so all but one is pinned
        if (from.length > 1) {
          from = from.filter(square => {
            const after = [...board]
            after[square] = ''
            after[to] = piece
            return !inCheck(after, white)
          })
        }
        if (from.length !== 1) return null
        move(from[0], to)
      }
    }

    keys.push(`${placement(board)} ${white ? 'b' : 'w'} ${castling || '-'}`)
  }

  return keys
}
