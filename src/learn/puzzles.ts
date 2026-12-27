// Puzzles that ship with the app, and which ones suit the player. Pure.
import type { SkillId } from './skills'

export interface Puzzle {
  id: string
  skill: SkillId
  rating: number
  fen: string
  /** Acceptable first moves. */
  good: string[]
  /** The whole solution: yours, theirs, yours. */
  line: string[]
}

export type Row = [id: string, skill: SkillId, rating: number, fen: string, line: string]

export const parsePack = (json: string): Puzzle[] =>
  (JSON.parse(json) as Row[]).map(([id, skill, rating, fen, moves]) => {
    const line = moves.split(' ')
    return { id, skill, rating, fen, line, good: [line[0]!] }
  })

/** Unseen first, then nearest the player's level. */
export function drillsFor(pool: Puzzle[], skill: SkillId, level: number, seen: string[], count: number): Puzzle[] {
  const had = new Set(seen)
  return pool.filter((p) => p.skill === skill)
    .sort((a, b) => Number(had.has(a.id)) - Number(had.has(b.id)) || Math.abs(a.rating - level) - Math.abs(b.rating - level))
    .slice(0, count)
}
