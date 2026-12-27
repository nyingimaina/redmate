// A finished game, as kept for review. Pure.
import type { Color, GameEvent } from '../core/types'
import type { Review } from './analyse'

export interface GameMeta {
  id: string
  date: number
  /** The sides played on this device: the ones to coach. */
  sides: Color[]
  opponent: string
  startFen?: string
}

export interface GameRecord extends GameMeta {
  moves: string[]
  result: Color | 'draw'
  reason: string
  review?: Review
}

/** Null for a game that has not ended, or had no moves. */
export function fromLog(log: readonly GameEvent[], meta: GameMeta): GameRecord | null {
  const end = log[log.length - 1]
  const moves = log.flatMap((e) => (e.kind === 'ply' ? [`${e.from}${e.to}${e.promotion ?? ''}`] : []))
  if (end?.kind !== 'gameover' || !moves.length) return null
  return { ...meta, moves, result: end.result, reason: end.reason }
}
