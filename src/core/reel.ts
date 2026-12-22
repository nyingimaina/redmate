// Which recent moves deserve a shot in the end-of-game replay. Pure: the 3D stage only draws them.
import type { PlyEvent } from './types'

export type MomentKind = 'strike' | 'check' | 'promote' | 'advance'
export interface Moment { kind: MomentKind; ev: PlyEvent }

export const momentKind = (ev: PlyEvent): MomentKind =>
  ev.captured ? 'strike' : ev.promotion ? 'promote' : ev.check ? 'check' : 'advance'

const WEIGHT: Record<MomentKind, number> = { strike: 3, promote: 2, check: 2, advance: 0 }

/**
 * Up to `count` moments from the last `window` plies: captures, promotions and checks first, the
 * latest quiet moves filling any gap. Always returned in the order they were played.
 */
export function pickMoments(plies: PlyEvent[], count: number, window = 16): Moment[] {
  return plies.slice(-window)
    .map((ev) => ({ kind: momentKind(ev), ev }))
    .sort((a, b) => WEIGHT[b.kind] - WEIGHT[a.kind] || b.ev.ply - a.ev.ply)
    .slice(0, Math.max(0, count))
    .sort((a, b) => a.ev.ply - b.ev.ply)
}
