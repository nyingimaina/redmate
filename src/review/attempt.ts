// Is the move tried on a second go about as good as the best one?
import { Chess } from 'chess.js'
import { positionCommand, type ReviewedGame } from './analyse'
import type { Searcher } from './engine'
import { winChance } from './grade'
import { split } from './position'

const CLOSE_ENOUGH = 0.05

/** `ply` is the move being retried (1-based). */
export async function isGoodEnough(engine: Searcher, game: ReviewedGame, ply: number, uci: string, nodes: number): Promise<boolean> {
  const earlier = game.moves.slice(0, ply - 1)
  const chess = new Chess(game.startFen)
  for (const m of earlier) chess.move(split(m))
  chess.move(split(uci))
  if (chess.isCheckmate()) return true
  const best = (await engine.search(positionCommand(game, ply - 1), nodes))[0]
  if (!best) return false
  if (chess.isGameOver()) return winChance(best.score) - 0.5 < CLOSE_ENOUGH
  const reply = (await engine.search(positionCommand({ ...game, moves: [...earlier, uci] }, ply), nodes))[0]
  return !!reply && winChance(best.score) - (1 - winChance(reply.score)) < CLOSE_ENOUGH
}
