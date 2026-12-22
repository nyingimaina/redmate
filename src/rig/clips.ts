// Clip data (shared by every rig). Keyed by the finisher ids in core/finishers.ts so that a new
// attack or death only needs a clip here, never a change in a presenter. Anything without a
// bespoke clip falls back to its weapon class / a generic limp death, so every finisher plays.
import type { WeaponClass } from '../core/types'
import { JOINTS, type Clip, type JointValues } from './types'

const k = (t: number, j: Partial<JointValues> = {}) => ({ t, j })

export const ATTACK_CLIPS: Record<string, Clip> = {
  // blade: cross-body slash
  slash: { keys: [k(0), k(0.35, { armF: 2.7, armB: -0.3, torso: -0.18, hop: 3 }), k(0.62, { armF: 0.7, armB: 0.7, torso: 0.3, legF: 0.3 }), k(1)] },
  // overhead chop
  cleave: { keys: [k(0), k(0.4, { armF: 3.0, armB: 2.5, torso: -0.22, hop: 8 }), k(0.65, { armF: 0.1, armB: 0.3, torso: 0.4, hop: -2 }), k(1)] },
  // blunt: heavier, slower overhead
  smash: { keys: [k(0), k(0.45, { armF: 3.1, armB: 3.0, torso: -0.3, hop: 10 }), k(0.64, { armF: -0.2, armB: 0.2, torso: 0.5, hop: -4, head: 0.2 }), k(1)] },
  // polearm: wind back, thrust forward
  lance: { keys: [k(0), k(0.35, { armF: 1.9, armB: -0.9, torso: -0.2 }), k(0.55, { armF: 1.35, armB: 0.4, torso: 0.25, legF: 0.35 }), k(1)] },
  // ranged: draw and loose
  shoot: { keys: [k(0), k(0.4, { armF: 1.5, armB: 1.5, head: 0.1 }), k(0.56, { armF: 1.5, armB: 1.0, torso: -0.1 }), k(1)] },
  // unarmed: both hands out, shaking
  throttle: { keys: [k(0), k(0.25, { armF: 1.3, armB: 1.3 }), k(0.45, { armF: 1.2, armB: 1.4, torso: 0.1 }), k(0.65, { armF: 1.3, armB: 1.2, torso: -0.1 }), k(1)] },
}

export const DEATH_CLIPS: Record<string, Clip> = {
  collapse: { keys: [k(0), k(0.5, { torso: 0.5, head: 0.6, armF: -0.8, armB: -0.8, legF: -0.3, legB: -0.3, hop: -4 }), k(1, { torso: 1.0, head: 0.8, armF: -1.0, armB: -1.0, hop: -8 })] },
  scream: { keys: [k(0), k(0.25, { head: -0.5, armF: 2.8, armB: 2.8 }), k(0.5, { head: -0.4, armF: 2.4, armB: 3.0, torso: -0.1 }), k(0.75, { head: -0.55, armF: 3.0, armB: 2.5 }), k(1, { head: -0.5, armF: 2.8, armB: 2.8, hop: 4 })] },
  ragdoll: { keys: [k(0), k(0.25, { armF: 2.4, armB: -1.0, legF: 1.0, legB: -0.8, torso: -0.3, head: 0.4 }), k(0.5, { armF: -1.2, armB: 2.6, legF: -0.9, legB: 1.1, torso: 0.4, head: -0.4 }), k(0.75, { armF: 2.0, armB: -0.6, legF: 0.9, legB: -1.0, torso: -0.3 }), k(1, { armF: 1.0, armB: 1.0, legF: 0.4, legB: 0.4 })] },
}

/** Looping end-of-game reactions (start == end so they loop seamlessly). */
export const REACTION_CLIPS: Record<'cheer' | 'mourn', Clip> = {
  cheer: { keys: [k(0, { armF: 2.8, armB: 2.4 }), k(0.25, { armF: 3.0, armB: 2.9, hop: 7, head: -0.15 }), k(0.5, { armF: 2.4, armB: 3.0 }), k(0.75, { armF: 3.0, armB: 2.4, hop: 7, head: 0.15 }), k(1, { armF: 2.8, armB: 2.4 })] },
  mourn: { keys: [k(0, { torso: 0.35, head: 0.55, armF: -0.4, armB: -0.4, hop: -4 }), k(0.5, { torso: 0.42, head: 0.62, armF: -0.5, armB: -0.5, hop: -5 }), k(1, { torso: 0.35, head: 0.55, armF: -0.4, armB: -0.4, hop: -4 })] },
}

for (const c of Object.values(ATTACK_CLIPS)) c.kind = 'attack'
for (const c of Object.values(DEATH_CLIPS)) c.kind = 'death'
REACTION_CLIPS.cheer.kind = 'cheer'
REACTION_CLIPS.mourn.kind = 'mourn'

const ATTACK_FALLBACK: Record<WeaponClass, string> = { blade: 'slash', blunt: 'smash', polearm: 'lance', ranged: 'shoot', unarmed: 'throttle' }
const DEATH_FALLBACK = 'collapse'

export function attackClip(id: string, cls?: WeaponClass): Clip {
  return ATTACK_CLIPS[id] ?? ATTACK_CLIPS[ATTACK_FALLBACK[cls ?? 'blade']]!
}
export function deathClip(id: string): Clip {
  return DEATH_CLIPS[id] ?? DEATH_CLIPS[DEATH_FALLBACK]!
}

export const REST: JointValues = { torso: 0, head: 0, armF: 0, armB: 0, legF: 0, legB: 0, hop: 0 }

const smooth = (u: number) => u * u * (3 - 2 * u)

/** Sample a clip at progress p. Missing joints in a key count as 0 (rest). */
export function sampleClip(clip: Clip, p: number): JointValues {
  const keys = clip.keys
  const out: JointValues = { ...REST }
  const at = (i: number, key: keyof JointValues) => keys[i]!.j?.[key] ?? 0
  if (p <= keys[0]!.t) { for (const key of [...JOINTS, 'hop'] as (keyof JointValues)[]) out[key] = at(0, key); return out }
  for (let i = 1; i < keys.length; i++) {
    if (p <= keys[i]!.t) {
      const u = smooth((p - keys[i - 1]!.t) / (keys[i]!.t - keys[i - 1]!.t || 1))
      for (const key of [...JOINTS, 'hop'] as (keyof JointValues)[]) out[key] = at(i - 1, key) + (at(i, key) - at(i - 1, key)) * u
      return out
    }
  }
  for (const key of [...JOINTS, 'hop'] as (keyof JointValues)[]) out[key] = at(keys.length - 1, key)
  return out
}
