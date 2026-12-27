// Which moves of a reviewed game are worth practising. Pure.
import type { ExplainedMove, ExplainedReview } from '../review/explained'
import { fensOf } from '../review/position'
import type { GameRecord } from '../review/record'
import { newCard, type Card } from './schedule'

/** A mistake this close to the line can be graded differently next time, so it makes no card. */
const CLEAR = 0.15

export function cardsFrom(record: GameRecord, now: number): Card[] {
  const review = record.review as ExplainedReview | undefined
  if (!review) return []
  const fens = fensOf(record)
  return (review.moves as ExplainedMove[])
    .filter((m) => record.sides.includes(m.mover) && m.better.length && (m.mark === 'blunder' || (m.mark === 'mistake' && m.lost >= CLEAR)))
    .map((m) => newCard({ fen: fens[m.ply - 1]!, played: m.uci, good: m.better.map((l) => l.pv[0]!), ...(m.why ? { skill: m.why.kind } : {}) }, now))
}
