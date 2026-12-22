// What the stage asks of a fighter. Blocky (fighter.ts) and realistic (human.ts) both answer it,
// so the director, camera and effects never care which is on screen.
import type * as THREE from 'three'

export interface Performer {
  readonly root: THREE.Group
  /** Far end of the weapon, for placing the blow. */
  readonly tip: THREE.Object3D
  walk(progress: number): void
  idle(worldMs: number): void
  cower(worldMs: number): void
  /** Attack clip at progress 0..1. */
  attack(p: number): void
  die(p: number, worldMs: number): void
  /** Go down on one knee; p 0..1. */
  kneel(p: number): void
  dispose(): void
}
