// Renderer-agnostic character-rig contract. A 2D paper-doll, a sprite-sheet or a 3D skeleton
// implement ActorProvider; the choreography, clip data and appearance mapping are shared and
// are written once. Nothing in this file (or clips.ts / appearance.ts) imports a renderer.
import type { Color, PieceType, WeaponClass } from '../core/types'

/**
 * Joints are angles in radians, *deltas from the rest pose*; 0 is rest.
 * Sign convention (so the same data can drive a 3D skeleton): positive = away from the body /
 * up for arms and legs, toward the facing direction for torso and head.
 * `hop` is a vertical offset of the whole body in rig units (+ is up).
 */
export type Joint = 'torso' | 'head' | 'armF' | 'armB' | 'legF' | 'legB'
export type JointValues = Record<Joint, number> & { hop: number }
export const JOINTS: Joint[] = ['torso', 'head', 'armF', 'armB', 'legF', 'legB']

/** armF is the weapon arm: the one nearest the target (an actor mirrors itself to face it). */
export interface RigKey {
  t: number // 0..1 progress
  j?: Partial<JointValues>
}
export interface Clip {
  /** What the movement is, for providers that pick a canned animation instead of joint angles. */
  kind?: 'attack' | 'death' | 'cheer' | 'mourn'
  keys: RigKey[]
}

export type Expression = 'calm' | 'fierce' | 'shock' | 'dead' | 'joy' | 'grief'
export type HairStyle = 'short' | 'long' | 'bun' | 'locs' | 'afro' | 'shaved' | 'braids'

/** Pure data describing how one character looks. Derived from the roster; no renderer types. */
export interface Appearance {
  characterId?: string
  side: Color
  pieceType: PieceType // drives headgear + build so the piece stays readable as a chess piece
  weapon: WeaponClass
  gender: 'f' | 'm'
  skin: number // 0xRRGGBB
  hair: number
  hairStyle: HairStyle
  outfit: number // uniform base: ivory for White, charcoal for Black
  trim: number // team accent: gold for White, crimson for Black
  accent: number // small culture-tinted accent (sash), never the main colour
  scale: number // overall size by piece rank
}

export interface Actor {
  /** Mirror so the weapon arm is toward `dir` (-1 left, +1 right). */
  face(dir: number): void
  /** Looping idle at absolute time (ms). */
  idle(timeMs: number): void
  /** Walk cycle; phase advances with distance travelled. */
  walk(phase: number): void
  /** Pose a clip at progress p in [0,1]; weight < 1 eases in from the rest pose. */
  play(clip: Clip, p: number, weight?: number): void
  expression(e: Expression): void
  dispose(): void
}

export interface ActorProvider<A extends Actor = Actor> {
  readonly name: string
  create(look: Appearance): A
}
