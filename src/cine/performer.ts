// What the stage asks of a king. The realistic one (human.ts) and the code-built stand-in used when
// its files fail to load (fighter.ts) both answer it.
import type * as THREE from 'three'
import type { Act, Pose } from './duel'
import type { V } from './ragdoll'
import type { WeaponId } from './finishers'

export type Part = 'head' | 'arm' | 'torso'
export type BodyPoint = 'head' | 'neck' | 'chest' | 'waist' | 'arm'
export interface Performer {
  readonly root: THREE.Group
  /** Far end of the weapon, for placing blows. */
  readonly tip: THREE.Object3D
  pose(pose: Pose): void
  /** For each strike, how far through its clip the weapon connects (the stage works this out). */
  hitAt: Partial<Record<Act, number>>
  /** World position of a body point, in the current pose. */
  point(at: BodyPoint): THREE.Vector3
  /** Grow `box` to take in whatever is in the hand, so the camera can keep it in frame. */
  bounds?(box: THREE.Box3): void
  /** The victory jig, `s` seconds in, eased in by `amount`. */
  dance?(weapon: WeaponId | undefined, s: number, amount: number): void
  /** Swap to a finishing weapon, or back to the king's own. */
  arm(id?: WeaponId): void
  holding(shown: boolean): void
  /** Stagger on top of the pose: hips, trunk and arms roll along and across the fight, knees give over planted feet. */
  sway(along: number, across: number, buckle: number, plant: number): void
  /** Twist back ready to strike, 0..1. */
  coil(amount: number): void
  /** Wash the whole body towards a colour: scorched, frozen. 0 puts it back. */
  tint(color: number, amount: number): void
  /** A loose copy of a body part as posed right now; undefined if this body cannot come apart. */
  cut(part: Part): THREE.Group | undefined
  /** Hide the part (and hand the weapon to the loose arm), or put it back. */
  setCut(part: Part, gone: boolean): void
  /** World positions of the joints a fall is worked out from (see ragdoll.ts). Absent: cannot crumple. */
  joints?(): V[]
  /** Bend the body, on top of the pose just set, so its joints sit at these points. */
  flop?(to: V[]): void
  dispose(): void
}
