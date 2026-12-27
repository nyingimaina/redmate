// Chooses puzzles from the Lichess database (CC0). Used by the build script only. Pure.
import { Chess } from 'chess.js'
import { split } from '../review/position'
import type { Puzzle } from './puzzles'
import type { SkillId } from './skills'

/** First match wins: a back-rank mate is also a mate in one. */
const THEMES: [theme: string, skill: SkillId][] = [
  ['backRankMate', 'backRank'], ['mateIn1', 'mate1'], ['fork', 'fork'], ['pin', 'pin'], ['skewer', 'skewer'],
  ['discoveredAttack', 'discovered'], ['trappedPiece', 'trapped'], ['hangingPiece', 'hanging'],
]

/** In the database the first move is the opponent's; the puzzle starts after it. */
export function fromRow(row: string, skill: SkillId): Puzzle | undefined {
  const [id, fen, moves, rating] = row.split(',')
  const [first, ...line] = (moves ?? '').split(' ')
  if (!id || !fen || !first || !line.length) return
  try {
    const chess = new Chess(fen)
    chess.move(split(first))
    return { id, skill, rating: Number(rating), fen: chess.fen(), good: [line[0]!], line }
  } catch {
    return
  }
}

/** A well-liked, well-tested, short puzzle on a taught theme. */
export function pickRow(row: string): Puzzle | undefined {
  const [, , moves, rating, deviation, popularity, plays, themes] = row.split(',')
  if (Number(popularity) < 85 || Number(plays) < 500 || Number(deviation) > 90 || Number(rating) >= 1800) return
  if ((moves ?? '').split(' ').length > 4) return
  const tags = (themes ?? '').split(' ')
  const found = THEMES.find(([theme]) => tags.includes(theme))
  return found && fromRow(row, found[1])
}
