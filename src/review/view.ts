// What the review screen says, worked out from the graded game. Pure.
import type { Color } from '../core/types'
import type { Review } from './analyse'
import type { Mark } from './grade'
import { sanOf } from './position'

export const SYMBOL: Record<Mark, string> = { positive: '\u2713', neutral: '', inaccuracy: '?!', mistake: '?', blunder: '??' }
const ORDER: Mark[] = ['positive', 'inaccuracy', 'mistake', 'blunder']

export interface MoveView {
  ply: number
  number: string
  san: string
  uci: string
  mark: Mark
  mine: boolean
  turning: boolean
  better: { uci: string; san: string }[]
  reply: string[]
}

export function buildView(review: Review, sides: Color[], fens: string[]) {
  const moves: MoveView[] = review.moves.map((m) => {
    const before = fens[m.ply - 1]!
    const [, turn, , , , full] = before.split(' ')
    return {
      ply: m.ply,
      number: `${full}${turn === 'w' ? '.' : '...'}`,
      san: m.san,
      uci: m.uci,
      mark: m.mark,
      mine: sides.includes(m.mover),
      turning: review.turningPoints.includes(m.ply),
      better: m.better.map((l) => ({ uci: l.pv[0]!, san: sanOf(before, l.pv[0]!) })),
      reply: m.reply,
    }
  })
  const mine = moves.filter((m) => m.mine)
  const best = mine.filter((m) => m.mark === 'positive').slice(0, 3)
  const sound = mine.filter((m) => m.mark === 'positive' || m.mark === 'neutral').length
  const praise = best.length
    ? `Well played: ${best.map((m) => `${m.number} ${m.san}`).join(', ')}.`
    : `${sound} of your ${mine.length} moves were sound.`
  const counts = ORDER.map((mark) => ({ mark, n: mine.filter((m) => m.mark === mark).length })).filter((c) => c.n)
  return { praise, counts, moves }
}
