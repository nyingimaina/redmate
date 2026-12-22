// What every renderer exposes beyond the core Presenter contract, so main.ts can swap them
// at runtime without knowing which one it holds.
import type { Color, PlyEvent, Presenter } from '../core/types'

export type GoreLevel = 'full' | 'cartoon' | 'off'
export type WeaponPack = 'real' | 'scifi'

export interface StyledPresenter extends Presenter {
  gore: GoreLevel
  pack: WeaponPack
  /** Skip every animation (accessibility / fatigue setting). */
  alwaysSkip: boolean
  /** Capture animation length: 1 quick, 1.5 normal, 2.2 dramatic. */
  tempo: number
  onPly?: (ev: PlyEvent) => void
  /** Sound/side-effect cues ("atk:slash", "death:scream", "move", "stop"). Presenter-agnostic ids. */
  onCue?: (id: string) => void
  setOrientation(c: Color): void
  clearDecals(): void
  /** Release listeners and GPU resources; the container is left empty. */
  destroy(): void
}
