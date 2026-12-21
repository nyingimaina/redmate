// Pure mood model: turns a ply into (who is winning, how tense is it). Presenter- and audio-agnostic,
// so lighting, camera or UI could use the same signal later. No DOM, no Web Audio.
import type { PlyEvent } from '../core/types'

export interface Mood {
  /** Which side is ahead; 'even' when material is level. */
  side: 'w' | 'b' | 'even'
  /** How far ahead, 0..1 (tanh of the material gap). */
  lead: number
  /** Signed lead for blending: +1 = White clearly winning, -1 = Black, 0 = level. */
  bias: number
  /** 0..1 dramatic tension. Climbs with the lead, thinning material, checks and few legal replies. */
  tension: number
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const FULL_ARMY = 39 // one side's non-king material at the start

export function material(board: PlyEvent['boardAfter']) {
  let w = 0, b = 0
  for (const p of Object.values(board)) (p.color === 'w' ? (w += VALUE[p.type] ?? 0) : (b += VALUE[p.type] ?? 0))
  return { w, b }
}

const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))

export function moodOf(ev: Pick<PlyEvent, 'boardAfter' | 'check' | 'replies' | 'ply'> & { mateThreat?: boolean }): Mood {
  const { w, b } = material(ev.boardAfter)
  const diff = w - b
  const lead = Math.tanh(Math.abs(diff) / 5)
  const side: Mood['side'] = Math.abs(diff) < 1 ? 'even' : diff > 0 ? 'w' : 'b'
  const bias = side === 'even' ? 0 : (side === 'w' ? 1 : -1) * lead
  // The less material left, the closer the end: 0 at the start, 1 with bare kings.
  const endgame = clamp(1 - (w + b) / (2 * FULL_ARMY))
  // Direct danger to the side to move: in check and/or few ways out.
  const pressure = (ev.check ? 0.2 : 0) + (ev.mateThreat ? 0.4 : 0) + (ev.replies <= 2 ? 0.35 : ev.replies <= 5 ? 0.2 : ev.replies <= 10 ? 0.08 : 0)
  const progress = clamp(ev.ply / 80)
  // A big lead in a thin position is the classic shape of "mate is coming".
  const tension = clamp(0.1 + 0.22 * lead + 0.2 * endgame + 0.2 * lead * endgame + pressure + 0.2 * progress)
  return { side, lead, bias, tension }
}
