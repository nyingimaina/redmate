// The analysis, plus a reason for each mistake that fits a known pattern.
import { analyse, positionCommand, type AnalyseOptions, type MoveReview, type Review, type ReviewedGame } from './analyse'
import { detect } from './detect'
import type { Line, Searcher } from './engine'
import type { Explanation } from './explain'
import { fensOf } from './position'

export type ExplainedMove = MoveReview & { why?: Explanation }
export type ExplainedReview = Review & { moves: ExplainedMove[] }

export async function analyseAndExplain(game: ReviewedGame, engine: Searcher, options: AnalyseOptions): Promise<ExplainedReview> {
  const seen = new Map<string, Line[]>() // the deepest answer for each position wins
  const listening: Searcher = {
    async search(position, nodes) {
      const lines = await engine.search(position, nodes)
      seen.set(position, lines)
      return lines
    },
  }
  const review = await analyse(game, listening, options)
  const fens = fensOf(game)
  const moves = review.moves.map((m): ExplainedMove => {
    if (m.mark === 'neutral' || m.mark === 'positive') return m
    const best = seen.get(positionCommand(game, m.ply - 1))?.[0]
    // A mate missed while still winning loses almost no winning chance, yet the mate is the lesson.
    const better = m.better.length || !best || best.pv[0] === m.uci ? m.better : [best]
    const why = detect({ fen: fens[m.ply - 1]!, uci: m.uci, reply: m.reply, best: better[0]?.pv ?? [], mark: m.mark })
    return { ...m, better, ...(why ? { why } : {}) }
  })
  return { ...review, moves }
}
