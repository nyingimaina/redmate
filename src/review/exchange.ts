// Who comes out ahead if the pieces are traded off on one square. Pure.
import { Chess, type Square } from 'chess.js'

export const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
export const NAME: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }

/** Material the side to move can win by capturing on `square`; it may always decline, so never negative. */
export function gain(fen: string, square: string): number {
  const chess = new Chess(fen)
  const takes = chess.moves({ verbose: true })
    .filter((m) => m.to === (square as Square) && m.captured)
    .sort((a, b) => (VALUE[a.piece] || 99) - (VALUE[b.piece] || 99)) // cheapest first, the king last
  const take = takes[0]
  if (!take) return 0
  chess.move(take.san)
  return Math.max(0, VALUE[take.captured!]! - gain(chess.fen(), square))
}
