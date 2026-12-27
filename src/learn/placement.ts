// A short mixed set that finds where a new player should start. Pure.
import type { Puzzle } from './puzzles'
import { levelOf, SKILLS, type Records } from './skills'

const SIZE = 9

/** One puzzle per skill, easy ones first, spread over the stages. */
export function placementSet(pool: Puzzle[]): Puzzle[] {
  const order = [...SKILLS].sort((a, b) => a.stage - b.stage)
  const skip = new Set(['defend', 'skewer', 'trapped'])
  return order.filter((s) => !skip.has(s.id)).flatMap((s) => {
    const mine = pool.filter((p) => p.skill === s.id).sort((a, b) => Math.abs(a.rating - 800) - Math.abs(b.rating - 800))
    return mine[0] ? [mine[0]] : []
  }).slice(0, SIZE)
}

/** Sets where drills begin. Nothing is declared solid from one try. */
export function placed(records: Records, results: { puzzle: Puzzle; right: boolean }[], _day: number): Records {
  const next = { ...records }
  for (const { puzzle, right } of results) {
    const level = right ? Math.max(levelOf(records, puzzle.skill), puzzle.rating + 100, 900) : Math.min(700, puzzle.rating)
    next[puzzle.skill] = { seen: records[puzzle.skill]?.seen ?? [], level }
  }
  return next
}
