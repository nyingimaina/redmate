// How long a person would sit on a move. Only the pause is human-like; the move itself is the engine's.
import { Chess } from 'chess.js'
import type { LegalMove } from '../core/types'

export type Pace = (fen: string, move: LegalMove) => number

/** Milliseconds. Forced and obvious replies come quickly; open middlegames take longer, now and then much longer. */
/** `left` is the time the mover has on its clock, if the game is timed: a person hurries when short. */
export const humanPace = (rnd: () => number = Math.random, left?: (fen: string) => number | undefined): Pace => (fen, move) => {
  const ms = think(rnd, fen, move)
  const remaining = left?.(fen)
  return remaining === undefined ? ms : Math.min(ms, Math.max(150, remaining / 30))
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
