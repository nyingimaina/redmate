import { Chess } from 'chess.js'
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

/** A row as shipped. Other accepted answers ride along only when there are any. */
export type PackedRow = [...Row, others?: string]

export function toRow(p: Puzzle): PackedRow {
  const row: PackedRow = [p.id, p.skill, p.rating, p.fen, p.line.join(' ')]
  const others = p.good.filter((m) => m !== p.line[0])
  if (others.length) row.push(others.join(' '))
  return row
}

export function parsePool(json: string): Puzzle[] {
  const rows = JSON.parse(json) as PackedRow[]
  return parsePack(json).map((p, i) => ({ ...p, good: [...p.good, ...(rows[i]![5]?.split(' ') ?? [])] }))
}

/** One move, and it mates. */
export function isMateInOne(p: Puzzle): boolean {
  if (p.line.length !== 1) return false
  const chess = new Chess(p.fen)
  const uci = p.line[0]!
  chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
  return chess.isCheckmate()
}

/** What the player is told over the board: enough that only the accepted answers answer it. */
export function promptFor(p: Puzzle, side: 'White' | 'Black'): string {
  const ask = isMateInOne(p) ? ' Mate in one.' : p.skill === 'safeCapture' ? ' Find the capture that leaves you ahead.' : ''
  return `${side} to move.${ask}`
}
