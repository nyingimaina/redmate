// Who is giving check. Worked out from the board alone, so a presenter can show it: it need not be
// the piece that just moved (a discovered check), and there can be two.
import type { BoardState, Color, Square } from './types'

const at = (file: number, rank: number) => String.fromCharCode(97 + file) + (rank + 1)
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const
const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]] as const

export interface Check { king: Square; by: Square[] }

/** The king of `color` if it is under attack, and from where. */
export function checkOn(board: BoardState, color: Color): Check | undefined {
  const king = Object.entries(board).find(([, p]) => p.type === 'k' && p.color === color)?.[0]
  if (!king) return undefined
  const f = king.charCodeAt(0) - 97, r = Number(king[1]) - 1
  const by: Square[] = []
  const enemy = (file: number, rank: number) => {
    if (file < 0 || file > 7 || rank < 0 || rank > 7) return undefined
    const p = board[at(file, rank)]
    return p && p.color !== color ? p.type : undefined
  }
  for (const [dx, dy] of KNIGHT) if (enemy(f + dx, r + dy) === 'n') by.push(at(f + dx, r + dy))
  const forward = color === 'w' ? 1 : -1 // enemy pawns attack from the far side
  for (const dx of [-1, 1]) if (enemy(f + dx, r + forward) === 'p') by.push(at(f + dx, r + forward))
  for (const [rays, slider] of [[STRAIGHT, 'r'], [DIAGONAL, 'b']] as const) {
    for (const [dx, dy] of rays) {
      for (let x = f + dx, y = r + dy; x >= 0 && x < 8 && y >= 0 && y < 8; x += dx, y += dy) {
        if (!board[at(x, y)]) continue
        const type = enemy(x, y)
        if (type === slider || type === 'q') by.push(at(x, y))
        break
      }
    }
  }
  return by.length ? { king, by } : undefined
}
