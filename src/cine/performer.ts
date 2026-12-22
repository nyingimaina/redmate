// What the stage asks of a king. The realistic one (human.ts) and the code-built stand-in used when
// its files fail to load (fighter.ts) both answer it.
import type * as THREE from 'three'
import type { Act, Pose } from './duel'

export type Part = 'head' | 'arm'
export interface Performer {
  readonly root: THREE.Group
  /** Far end of the weapon, for placing blows. */
  readonly tip: THREE.Object3D
  pose(pose: Pose): void
  /** For each strike, how far through its clip the weapon connects (the stage works this out). */
  hitAt: Partial<Record<Act, number>>
  /** World position of a body point, in the current pose. */
  point(at: 'head' | 'neck' | 'chest' | 'arm'): THREE.Vector3
  /** A loose copy of a body part as posed right now; undefined if this body cannot come apart. */
  cut(part: Part): THREE.Group | undefined
  /** Hide the part (and hand the weapon to the loose arm), or put it back. */
  setCut(part: Part, gone: boolean): void
  dispose(): void
}
