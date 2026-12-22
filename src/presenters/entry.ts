// The two armies charge in from opposite edges as a game is set up: front lines first, the ranks
// behind them, and the kings last, each side lunging at the other as it arrives. Both boards and the
// sound read this one timetable. All of it is over in a little more than a second.
import type { Square } from '../core/types'

export const DROP = 340
const KINGS = 760
export const isKingSquare = (sq: Square) => sq === 'e1' || sq === 'e8'
/** Delay before the piece on `sq` sets off, in ms. Mirrored, so the sides move as one. */
export function entryDelay(sq: Square) {
  const file = sq.charCodeAt(0) - 97, rank = Number(sq[1])
  if (isKingSquare(sq)) return KINGS
  const pawns = rank > 1 && rank < 8
  return (pawns ? 0 : 240) + Math.abs(file - 3.5) * 55
}
/** When the two lines are heard hitting the board, and when the kings are. */
export const ENTRY_LANDS = [...new Set(['a2', 'b2', 'c2', 'd2', 'a1', 'b1', 'c1', 'd1'].map((s) => Math.round(entryDelay(s) + DROP * 0.7)))].sort((a, b) => a - b)
export const ENTRY_KINGS = KINGS + DROP * 0.7
