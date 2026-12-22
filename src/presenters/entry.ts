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
// Each piece has its own voice on the marble: small ones ring high, heavy ones knock low.
const VOICE: Record<string, number> = { a: 0.78, b: 0.92, c: 1.02, d: 0.68, e: 0.6, f: 1.02, g: 0.92, h: 0.78 }
/** When every piece but the kings is heard hitting the board, and how it sounds. */
export const ENTRY_LANDS = ['1', '2', '7', '8'].flatMap((rank) => [...'abcdefgh'].map((file) => file + rank))
  .filter((s) => !isKingSquare(s))
  .map((s) => ({ ms: entryDelay(s) + DROP * 0.7, pitch: s[1] === '2' || s[1] === '7' ? 1.28 : VOICE[s[0]!]! }))
export const ENTRY_KINGS = KINGS + DROP * 0.7
