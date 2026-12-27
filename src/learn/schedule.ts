// When a mistake comes back. Pure; the clock is passed in.
import type { Kind } from '../review/explain'

/** Days until the next look, after each clean solve. Starting values. */
export const INTERVALS = [1, 3, 7, 16, 35]
const SESSION = 10

export interface Mistake {
  /** The position before the mistake. */
  fen: string
  played: string
  good: string[]
  skill?: Kind
}

export interface Card extends Mistake {
  id: string
  added: number
  step: number
  /** Undefined once learned. */
  due?: number
  misses: number
}

/** First try, no help; right after a hint; or wrong. */
export type Outcome = 'solved' | 'hinted' | 'missed'

/** Midnight (local) `days` after `now`: "tomorrow" means tomorrow, not 24 hours from now. */
function after(now: number, days: number) {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + days)
  return d.getTime()
}

export const newCard = (m: Mistake, now: number): Card =>
  ({ ...m, id: `${m.fen}|${m.played}`, added: now, step: 0, due: after(now, INTERVALS[0]!), misses: 0 })

export function answered(card: Card, outcome: Outcome, now: number): Card {
  if (outcome === 'missed') return { ...card, step: 0, misses: card.misses + 1, due: after(now, INTERVALS[0]!) }
  if (outcome === 'hinted') return { ...card, due: after(now, INTERVALS[0]!) }
  const step = card.step + 1
  const days = INTERVALS[step]
  return { ...card, step, due: days === undefined ? undefined : after(now, days) }
}

export const dueCards = (cards: Card[], now: number) =>
  cards.filter((c) => c.due !== undefined && c.due <= now).sort((a, b) => a.added - b.added).slice(0, SESSION)

export function nextDue(cards: Card[]): number | undefined {
  const times = cards.flatMap((c) => (c.due === undefined ? [] : [c.due]))
  return times.length ? Math.min(...times) : undefined
}
