// Positions for the review: what the rules say (FEN) and what the board draws. Pure.
import { Chess } from 'chess.js'
import type { BoardState, PieceType } from '../core/types'
import type { ReviewedGame } from './analyse'

/** The position before the first move and after each one. */
export function fensOf(game: ReviewedGame): string[] {
  const chess = new Chess(game.startFen)
  return [chess.fen(), ...game.moves.map((uci) => { chess.move(split(uci)); return chess.fen() })]
}

export const split = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })

const find = (fen: string, uci: string) => new Chess(fen).moves({ verbose: true }).find((m) => m.lan === uci)

export const sanOf = (fen: string, uci: string) => find(fen, uci)?.san ?? uci

/** The board after a move, keeping each character on its piece. */
export function applyMove(board: BoardState, fen: string, uci: string): BoardState {
  const m = find(fen, uci)
  const piece = m && board[m.from]
  if (!m || !piece) return board
  const next = { ...board }
  delete next[m.from]
  if (m.flags.includes('e')) delete next[m.to[0]! + m.from[1]!]
  next[m.to] = m.promotion ? { ...piece, type: m.promotion as PieceType } : piece
  if (m.flags.includes('k') || m.flags.includes('q')) {
    const rank = m.from[1]!
    const [from, to] = m.flags.includes('k') ? ['h' + rank, 'f' + rank] : ['a' + rank, 'd' + rank]
    const rook = next[from]
    if (rook) { next[to] = rook; delete next[from] }
  }
  return next
}
