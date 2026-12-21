// Material accounting, kept free of any UI. "Strength" in the strips is material points; captured pieces
// are read from what was actually taken (the ply log), so a promotion can never double count.
import type { BoardState, Color, PieceType, PlyEvent } from './types'

export const VALUE: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
/** Display order for captured pieces: most valuable first. */
export const ORDER: PieceType[] = ['q', 'r', 'b', 'n', 'p']

export interface Material {
  /** Points of each side's pieces still on the board. */
  points: Record<Color, number>
  /** Pieces each side has lost (shown in the strip of the side that took them), most valuable first. */
  lost: Record<Color, PieceType[]>
  /** Positive = the side named is ahead by that many points; none when level. */
  lead?: { side: Color; points: number }
}

export function materialOf(board: BoardState, plies: readonly PlyEvent[]): Material {
  const points: Record<Color, number> = { w: 0, b: 0 }
  for (const p of Object.values(board)) points[p.color] += VALUE[p.type]
  const lost: Record<Color, PieceType[]> = { w: [], b: [] }
  for (const ev of plies) if (ev.captured) lost[ev.captured.piece.color].push(ev.captured.piece.type)
  for (const c of ['w', 'b'] as Color[]) lost[c].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
  const d = points.w - points.b
  return { points, lost, lead: d === 0 ? undefined : { side: d > 0 ? 'w' : 'b', points: Math.abs(d) } }
}
