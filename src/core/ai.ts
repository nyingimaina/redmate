// Small alpha-beta engine so the POC has zero heavy dependencies.
// Swap for Stockfish (WASM, in a Worker) later by implementing the same Transport.
import { Chess } from 'chess.js'
import type { Move } from 'chess.js'
import type { LegalMove, PieceType } from './types'

const VALUE: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 }

function evaluate(chess: Chess): number {
  // Positive = good for white. Material plus a small centre bonus.
  let score = 0
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell) continue
      const file = cell.square.charCodeAt(0) - 97
      const rank = Number(cell.square[1]) - 1
      const centre = 3.5 - Math.max(Math.abs(file - 3.5), Math.abs(rank - 3.5))
      const v = VALUE[cell.type]! + (cell.type === 'p' || cell.type === 'n' ? centre * 6 : centre * 2)
      score += cell.color === 'w' ? v : -v
    }
  }
  return score
}

function ordered(chess: Chess) {
  return chess.moves({ verbose: true }).sort((a, b) => {
    const sa = a.captured ? VALUE[a.captured]! * 10 - VALUE[a.piece]! : 0
    const sb = b.captured ? VALUE[b.captured]! * 10 - VALUE[b.piece]! : 0
    return sb - sa
  })
}

function search(chess: Chess, depth: number, alpha: number, beta: number): number {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? -100000 - depth : 100000 + depth
  if (chess.isDraw()) return 0
  if (depth === 0) return evaluate(chess)
  const white = chess.turn() === 'w'
  let best = white ? -Infinity : Infinity
  for (const m of ordered(chess)) {
    chess.move(m)
    const s = search(chess, depth - 1, alpha, beta)
    chess.undo()
    if (white) { best = Math.max(best, s); alpha = Math.max(alpha, s) }
    else { best = Math.min(best, s); beta = Math.min(beta, s) }
    if (beta <= alpha) break
  }
  return best
}

/** depth 1 = weak, 2 = casual, 3 = slower but decent. A little randomness keeps games varied. */
export function bestMove(fen: string, depth = 2): LegalMove | null {
  const chess = new Chess(fen)
  const white = chess.turn() === 'w'
  let bestScore = white ? -Infinity : Infinity
  let pick: Move | null = null
  for (const m of ordered(chess)) {
    chess.move(m)
    const s = search(chess, depth - 1, -Infinity, Infinity) + (Math.random() - 0.5) * 6
    chess.undo()
    if (white ? s > bestScore : s < bestScore) { bestScore = s; pick = m }
  }
  const m = pick as Move | null
  return m ? { from: m.from, to: m.to, promotion: m.promotion as PieceType | undefined } : null
}
