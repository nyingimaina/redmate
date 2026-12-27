// How good was a move? By how much of the winning chance it gave away. Pure.
import type { Line } from './engine'
import type { Score } from './uci'

export type Mark = 'positive' | 'neutral' | 'inaccuracy' | 'mistake' | 'blunder'

/** Starting values from the trial; tune here. */
const LOSS = { notable: 0.02, inaccuracy: 0.05, mistake: 0.1, blunder: 0.2 }
const ONLY_GOOD = 0.1
const NEARLY_BEST = 0.03
const OPENING_PLIES = 6

/** 0..1 for the side the score belongs to. */
export function winChance(score: Score): number {
  if ('mate' in score) return score.mate > 0 ? 1 : 0
  return 1 / (1 + 10 ** (-score.cp / 400))
}

export interface GradeInput {
  /** The move made, in UCI form. */
  played: string
  /** 1-based. */
  ply: number
  /** How many moves were legal. */
  legal: number
  /** The engine's lines before the move, best first. */
  before: Line[]
  /** The position after the move, scored for the side that made it. */
  after: Score
  winsMaterial: boolean
}

export function grade(g: GradeInput): { mark: Mark; lost: number } {
  if (g.legal <= 1) return { mark: 'neutral', lost: 0 }
  const best = g.before[0]!
  const lost = Math.max(0, winChance(best.score) - winChance(g.after))
  const mateFor = (s: Score) => 'mate' in s && s.mate > 0
  const mateAgainst = (s: Score) => 'mate' in s && s.mate < 0
  if ((mateFor(best.score) && !mateFor(g.after)) || (mateAgainst(g.after) && !mateAgainst(best.score))) return { mark: 'blunder', lost }

  if (lost < LOSS.notable) {
    const second = g.before[1]
    const onlyGood = !!second && best.pv[0] === g.played && winChance(best.score) - winChance(second.score) >= ONLY_GOOD
    if (onlyGood || g.winsMaterial || mateFor(g.after)) return { mark: 'positive', lost }
  }
  if (lost < LOSS.inaccuracy || (g.ply <= OPENING_PLIES && lost < LOSS.mistake)) return { mark: 'neutral', lost }
  return { mark: lost >= LOSS.blunder ? 'blunder' : lost >= LOSS.mistake ? 'mistake' : 'inaccuracy', lost }
}

/** Up to two lines that beat what was played; among the nearly best, captures and checks come first. */
export function betterOptions(lines: Line[], played: string, playedChance: number, isSimple: (uci: string) => boolean): Line[] {
  const top = lines[0] ? winChance(lines[0].score) : 0
  const rank = (l: Line) => (top - winChance(l.score) <= NEARLY_BEST ? (isSimple(l.pv[0]!) ? 0 : 1) : 2)
  return lines
    .filter((l) => l.pv[0] !== played && winChance(l.score) > playedChance)
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 2)
}
