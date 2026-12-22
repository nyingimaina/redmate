// The winner's victory jig. Which routine depends on what is in their hand, and each weapon keeps its
// own tempo, so no two endings celebrate quite alike.
import type { WeaponId } from './finishers'

export type Routine = 'pump' | 'rev' | 'twirl' | 'wiggle' | 'wave'

/** Arm directions as [forward, up, out to that arm's own side], upper arm then forearm. */
export interface Step { right: [Dir, Dir]; left: [Dir, Dir]; hop: number; turn: number; sway: number }
type Dir = [number, number, number]

const ROUTINE: Partial<Record<WeaponId, Routine>> = {
  chainsaw: 'rev', sawdisc: 'rev', launcher: 'rev', flamer: 'rev',
  scythe: 'twirl', pitchfork: 'twirl', skullstaff: 'twirl', hook: 'twirl',
  shotgun: 'wiggle', revolver: 'wiggle', crossbow: 'wiggle', longbow: 'wiggle',
  plasma: 'wave', raygun: 'wave', cryo: 'wave', coil: 'wave', gravity: 'wave', voidorb: 'wave',
}
export const routineFor = (weapon?: WeaponId): Routine => (weapon && ROUTINE[weapon]) || 'pump' // swords, axes, cleavers

/** The pose `s` seconds into the dance. */
export function stepAt(weapon: WeaponId | undefined, s: number): Step {
  const tempo = 1.7 + ([...(weapon ?? 'sword')].reduce((n, c) => n + c.charCodeAt(0), 0) % 7) * 0.13
  const b = s * tempo * Math.PI * 2, sin = Math.sin(b), bounce = Math.abs(Math.sin(b / 2))
  const onHip: [Dir, Dir] = [[0, -0.6, 0.8], [0.25, -0.25, -0.9]]
  switch (routineFor(weapon)) {
    case 'rev': { // both arms overhead, shaking it, hopping
      const shake = Math.sin(b * 3) * 0.15
      const up: [Dir, Dir] = [[0.25, 0.9, 0.45], [0.15 + shake, 1, -0.3]]
      return { right: up, left: up, hop: bounce * 0.2, turn: sin * 0.25, sway: sin * 0.12 }
    }
    case 'twirl': // round and round, weapon held out
      return { right: [[0.1, 0.15, 1], [0.2, 0.6, 0.7]], left: [[0, 0.1, 1], [0.3, 0.5, 0.5]], hop: bounce * 0.1, turn: s * tempo * 3, sway: sin * 0.08 }
    case 'wiggle': // weapon to the sky, hips going
      return { right: [[0.25, 0.55, 0.7], [0, 1, 0]], left: [[0.1, -0.35 + sin * 0.5, 0.9], [0.5, 0.2 + sin * 0.6, 0.2]], hop: bounce * 0.07, turn: sin * 0.55, sway: sin * 0.3 }
    case 'wave': { // a ripple from one hand to the other
      const arm = (k: number): [Dir, Dir] => [[0.1, Math.sin(b - k) * 0.55, 1], [0.2, Math.sin(b - k - 1.3) * 0.9, 0.8]]
      return { right: arm(0), left: arm(2.4), hop: bounce * 0.05, turn: Math.sin(b / 2) * 0.3, sway: sin * 0.18 }
    }
    default: // punch the sky with it, other hand on hip
      return { right: [[0.2, 0.35 + bounce * 0.8, 0.55], [0.05, 1, 0.1]], left: onHip, hop: bounce * 0.16, turn: Math.sin(b / 4) * 0.35, sway: sin * 0.16 }
  }
}
