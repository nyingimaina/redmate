// How much trouble a player is in, 0..1, read off the board. It colours the call to their turn.
import { Chess } from 'chess.js'
import type { PieceSymbol, Square as ChessSquare } from 'chess.js'
import type { BoardState, Color, Square } from '../core/types'

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const clamp = (v: number) => Math.max(0, Math.min(1, v))

export function threatTo(board: BoardState, side: Color): number {
  const chess = new Chess()
  chess.clear()
  for (const [sq, p] of Object.entries(board)) chess.put({ type: p.type, color: p.color }, sq as ChessSquare)
  const foe: Color = side === 'w' ? 'b' : 'w'
  let behind = 0, loose = 0, king: Square | undefined
  for (const [sq, p] of Object.entries(board)) {
    behind += p.color === foe ? VALUE[p.type] : -VALUE[p.type]
    if (p.color !== side) continue
    if (p.type === 'k') king = sq
    // Attacked with nothing to recapture it.
    else if (chess.isAttacked(sq as ChessSquare, foe) && !chess.isAttacked(sq as ChessSquare, side)) loose += VALUE[p.type]
  }
  let siege = 0, check = 0
  if (king) {
    const f = king.charCodeAt(0), r = Number(king[1])
    let around = 0, hot = 0
    for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) {
      const file = f + df, rank = r + dr
      if ((!df && !dr) || file < 97 || file > 104 || rank < 1 || rank > 8) continue
      around++
      if (chess.isAttacked((String.fromCharCode(file) + rank) as ChessSquare, foe)) hot++
    }
    siege = hot / around
    check = chess.isAttacked(king as ChessSquare, foe) ? 1 : 0
  }
  return clamp(0.45 * clamp(behind / 10) + 0.25 * check + 0.35 * siege + 0.2 * clamp(loose / 6))
}
