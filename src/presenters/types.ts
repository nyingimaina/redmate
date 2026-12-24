// What every renderer exposes beyond the core Presenter contract, so main.ts can swap them
// at runtime without knowing which one it holds.
import type { BoardState, Color, PlyEvent, Presenter, Square } from '../core/types'

export type GoreLevel = 'full' | 'cartoon' | 'off'
export type WeaponPack = 'real' | 'scifi'

export interface Past { board: BoardState; from?: Square; to?: Square }

export interface StyledPresenter extends Presenter {
  gore: GoreLevel
  pack: WeaponPack
  /** Skip every animation (accessibility / fatigue setting). */
  alwaysSkip: boolean
  /** Capture animation length: 1 quick, 1.5 normal, 2.2 dramatic. */
  tempo: number
  onPly?: (ev: PlyEvent) => void
  /** Asked on the mating move: true leaves the board as it was, for the ending to make that move itself. */
  handOver?: (ev: PlyEvent) => boolean
  /** Sound/side-effect cues ("atk:slash", "death:scream", "move", "stop"). Presenter-agnostic ids. */
  onCue?: (id: string) => void
  setOrientation(c: Color): void
  /** Show an earlier position (input off) without touching the live one; no argument goes back to it. */
  review(past?: Past): void
  /** Finish any animation now. */
  skip(): void
  /** Drop the pieces into place; the returned call lands them at once. */
  enter(delay: (sq: Square) => number, ms: number): () => void
  clearDecals(): void
  /** Release listeners and GPU resources; the container is left empty. */
  destroy(): void
}
