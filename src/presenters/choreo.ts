// Renderer-agnostic capture choreography. A presenter (2D, 2.5D, 3D) asks for a plan and then
// realises it in its own space; the timings, ordering and which effects fire live here once.
import type { BoardState, Square } from '../core/types'
import type { GoreLevel } from './types'

export interface CapturePlan {
  lungeMs: number
  attackMs: number
  deathMs: number
  deathDelayMs: number
  bannerMs: number
  shake: boolean
  flash: { color: number; alpha: number } | null
  particles: 'blood' | 'confetti' | 'none'
  stain: boolean
  /** Put the banner on the half of the screen away from the victim. */
  bannerOnTop: boolean
}

export function planCapture(o: { gore: GoreLevel; victimScreenRow: number /* 0 = top, 7 = bottom */ }): CapturePlan {
  const off = o.gore === 'off'
  return {
    lungeMs: off ? 160 : 300,
    attackMs: off ? 200 : 520,
    deathMs: off ? 250 : 750,
    deathDelayMs: off ? 0 : 120,
    bannerMs: off ? 450 : 1300,
    shake: !off,
    flash: off ? null : o.gore === 'full' ? { color: 0xc80000, alpha: 0.45 } : { color: 0xffffff, alpha: 0.5 },
    particles: off ? 'none' : o.gore === 'full' ? 'blood' : 'confetti',
    stain: o.gore === 'full',
    bannerOnTop: o.victimScreenRow >= 4,
  }
}

/** A sound (or any other timed side effect) a presenter should trigger. `at` is ms from the phase start. */
export interface Cue {
  at: number
  id: string
}

/** Cues for the impact phase (start = the moment the lunge lands). Same ids in every presenter. */
export function captureCues(plan: CapturePlan, attackId: string, deathId: string): Cue[] {
  return [
    { at: 0, id: `atk:${attackId}` },
    { at: plan.deathDelayMs, id: `death:${deathId}` },
  ]
}

export const moveCues = (): Cue[] => [{ at: 200, id: 'move' }]

/** Fires cues on timers; cancel() (skip / teardown) drops any that have not fired yet. */
export class CueRunner {
  private timers = new Set<ReturnType<typeof setTimeout>>()
  run(cues: Cue[], fn?: (id: string) => void) {
    if (!fn) return
    for (const c of cues) {
      if (c.at <= 0) { fn(c.id); continue }
      const t = setTimeout(() => { this.timers.delete(t); fn(c.id) }, c.at)
      this.timers.add(t)
    }
  }
  cancel() {
    for (const t of this.timers) clearTimeout(t)
    this.timers.clear()
  }
}

export interface FinalePlan {
  /** Squares of the winner's / loser's surviving pieces (empty for a draw). */
  winners: Square[]
  losers: Square[]
  whitePieces: number
  blackPieces: number
  title: string
  line: string
  /** gameover:<result>:<whitePieces>:<blackPieces> */
  cue: string
}

/** What the ending looks and sounds like, from the final board. Presenter-agnostic. */
export function planFinale(ev: { result: 'w' | 'b' | 'draw'; reason: string; boardAfter: BoardState }): FinalePlan {
  const w: Square[] = [], b: Square[] = []
  for (const [sq, p] of Object.entries(ev.boardAfter)) (p.color === 'w' ? w : b).push(sq)
  const winners = ev.result === 'w' ? w : ev.result === 'b' ? b : []
  const losers = ev.result === 'w' ? b : ev.result === 'b' ? w : []
  const flawless = ev.result !== 'draw' && winners.length === 16 // won without losing a single piece
  const side = ev.result === 'w' ? 'White' : 'Black'
  const title = ev.result === 'draw' ? (ev.reason === 'stalemate' ? 'STALEMATE' : 'DRAW') : flawless ? 'FLAWLESS VICTORY' : ev.reason === 'checkmate' ? 'CHECKMATE' : 'VICTORY'
  const line = ev.result === 'draw' ? ev.reason : `${side} wins · ${winners.length} piece${winners.length === 1 ? '' : 's'} left`
  return { winners, losers, whitePieces: w.length, blackPieces: b.length, title, line, cue: `gameover:${ev.result}:${w.length}:${b.length}` }
}
