// A rough "who is ahead", from material and pressure on the kings. Not an engine verdict: it is there
// for the mood of the page, and says so in the settings.
import { materialOf } from './material'
import { threatTo } from '../audio/threat'
import type { BoardState, PlyEvent } from './types'

/** -1 (Black is winning) .. 1 (White is winning). */
export function advantage(board: BoardState, plies: PlyEvent[]): number {
  if (!plies.length) return 0
  const lead = materialOf(board, plies).lead
  const material = lead ? (lead.side === 'w' ? lead.points : -lead.points) : 0
  const pressure = threatTo(board, 'b') - threatTo(board, 'w')
  return Math.tanh((material + pressure * 3) / 6)
}
