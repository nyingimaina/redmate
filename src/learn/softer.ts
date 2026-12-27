// A beginner is told about what can be seen on the board; finer points wait. Pure.
import type { ExplainedMove, ExplainedReview } from '../review/explained'

/** A loss of winning chances below this, with no visible reason, is left alone. */
const VISIBLE = 0.25

export function softened(review: ExplainedReview, beginner: boolean): ExplainedReview {
  if (!beginner) return review
  const moves = (review.moves as ExplainedMove[]).map((m) => (m.mark === 'mistake' && !m.why && m.lost < VISIBLE ? { ...m, mark: 'neutral' as const } : m))
  const quiet = new Set(moves.filter((m) => m.mark === 'neutral').map((m) => m.ply))
  return { ...review, moves, turningPoints: review.turningPoints.filter((ply) => !quiet.has(ply)) }
}
