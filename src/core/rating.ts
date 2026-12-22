// The player's rating against the computer (Elo). Kept on this device: there is no server.
export interface Rating { value: number; wins: number; draws: number; losses: number; change: number }
export const NEW_RATING: Rating = { value: 800, wins: 0, draws: 0, losses: 0, change: 0 }

/** Estimated strength of each rung of the AI ladder. Estimates, not measured against rated players. */
export const AI_RATINGS = [350, 500, 650, 800, 950, 1100, 1250, 1400] as const
/** The fixed levels, as rungs of that ladder. */
export const LEVEL_RUNG: Record<number, number> = { 1: 2, 2: 5, 3: 7 }

export const games = (r: Rating) => r.wins + r.draws + r.losses
export const provisional = (r: Rating) => games(r) < 10

/** `score`: 1 won, 0 lost, 0.5 drew. Moves faster while the rating is still finding its level. */
export function rate(r: Rating, opponent: number, score: 0 | 0.5 | 1): Rating {
  const expected = 1 / (1 + 10 ** ((opponent - r.value) / 400))
  const value = Math.max(100, Math.round(r.value + (provisional(r) ? 40 : 20) * (score - expected)))
  return { value, change: value - r.value, wins: r.wins + +(score === 1), draws: r.draws + +(score === 0.5), losses: r.losses + +(score === 0) }
}
