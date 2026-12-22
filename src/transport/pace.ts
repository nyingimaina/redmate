// How long a person would sit on a move. Only the pause is human-like; the move itself is the engine's.
import { Chess } from 'chess.js'
import type { LegalMove } from '../core/types'

export type Pace = (fen: string, move: LegalMove) => number

/** Milliseconds. Forced and obvious replies come quickly; open middlegames take longer, now and then much longer. */
/** `left` is the time the mover has on its clock, if the game is timed: a person hurries when short. */
export const humanPace = (rnd: () => number = Math.random, left?: (fen: string) => number | undefined, tempo?: () => number | undefined): Pace => (fen, move) => {
  const theirs = tempo?.()
  const ms = theirs === undefined ? think(rnd, fen, move) : matched(rnd, fen, move, theirs)
  const remaining = left?.(fen)
  return remaining === undefined ? ms : Math.min(ms, Math.max(150, remaining / 30))
}

/** A shade quicker than the player, stretched or shrunk by how much the position asks of anyone. */
const matched = (rnd: () => number, fen: string, move: LegalMove, theirs: number) => {
  const c = new Chess(fen)
  const legal = c.moves({ verbose: true })
  if (legal.length <= 1) return 600 + rnd() * 500
  const weight = legal.find((m) => m.from === move.from && m.to === move.to)?.captured ? 0.7 : c.inCheck() ? 1.1 : 1
  const stare = rnd() < 0.1 ? 1.5 : 1
  return Math.round(Math.max(1000, Math.min(12_000, theirs * 0.8 * weight * stare * (0.75 + rnd() * 0.5))))
}

const think = (rnd: () => number, fen: string, move: LegalMove) => {
  const between = (a: number, b: number) => a + rnd() * (b - a)
  const c = new Chess(fen)
  const legal = c.moves({ verbose: true })
  if (legal.length <= 1) return between(600, 1100) // nothing to think about
  const moveNo = Number(fen.split(' ')[5]) || 1
  if (moveNo <= 5) return between(800, 2000) // opening moves come from memory
  if (legal.find((m) => m.from === move.from && m.to === move.to)?.captured) return between(1000, 2600)
  if (c.inCheck()) return between(1500, 3200)
  return rnd() < 0.15 ? between(4500, 7500) : between(1500, 4000) // sometimes they really sit and stare
}
