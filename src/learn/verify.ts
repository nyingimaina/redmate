// Does the engine agree with a puzzle's answers? Used by the checking script. Pure.
import { Chess } from 'chess.js'
import { winChance } from '../review/grade'
import { split } from '../review/position'
import { isMateInOne, type Puzzle } from './puzzles'
import type { Score } from '../review/uci'

export interface Scored { uci: string; score: Score }

/** Centipawns, with mates above any material: sooner is better. */
const value = (s: Score) => ('mate' in s ? (s.mate > 0 ? 100_000 - s.mate : -100_000 - s.mate) : s.cp)

const POOR = 0.1
const AS_GOOD = { chance: 0.05, cp: 100 }

/** `good` are the accepted answers, `others` the engine's own favourites among the rest. Keeping none drops the puzzle. */
export function judge(good: Scored[], others: Scored[]): { keep: string[] } {
  const best = Math.max(...[...good, ...others].map((m) => winChance(m.score)))
  const kept = good.filter((m) => winChance(m.score) >= best - POOR)
  if (!kept.length) return { keep: [] }
  const top = kept.reduce((a, b) => (value(b.score) > value(a.score) ? b : a))
  const rival = others.some((o) => winChance(o.score) >= winChance(top.score) - AS_GOOD.chance && value(o.score) >= value(top.score) - AS_GOOD.cp)
  return { keep: rival ? [] : kept.map((m) => m.uci) }
}

/** Would this unlisted move be a fair answer to what the puzzle asks? Any mate is accepted on the board already. */
export function isRival(p: Puzzle, fen: string, uci: string): boolean {
  if (p.good.includes(uci) || isMateInOne(p)) return false
  const chess = new Chess(fen)
  const move = chess.move(split(uci))
  if (chess.isCheckmate()) return false
  return p.skill !== 'safeCapture' || !!move.captured
}
