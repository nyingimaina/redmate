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
  particles: 'blood' | 'confetti' | 'dust' | 'none'
  /** The victim cracks into pieces and falls (carved pieces always; anyone when gore is off). */
  crumble: boolean
  stain: boolean
  /** Put the banner on the half of the screen away from the victim. */
  bannerOnTop: boolean
}

export function planCapture(o: { gore: GoreLevel; victimScreenRow: number /* 0 = top, 7 = bottom */; carved?: boolean; tempo?: number }): CapturePlan {
  const off = o.gore === 'off'
  const crumble = off || !!o.carved
  const tempo = o.tempo ?? 1
  const plan: CapturePlan = {
    crumble,
    lungeMs: off ? 160 : 300,
    attackMs: off ? 200 : 520,
    deathMs: crumble ? 1000 : 750,
    deathDelayMs: off ? 0 : 120,
    bannerMs: off ? 450 : 1300,
    shake: !off,
    flash: off ? null : o.gore === 'full' && !crumble ? { color: 0xc80000, alpha: 0.45 } : { color: 0xffffff, alpha: 0.5 },
    particles: crumble ? (o.gore === 'cartoon' ? 'confetti' : 'dust') : o.gore === 'full' ? 'blood' : 'confetti',
    stain: o.gore === 'full' && !crumble,
    bannerOnTop: o.victimScreenRow >= 4,
  }
  for (const key of ['lungeMs', 'attackMs', 'deathMs', 'deathDelayMs', 'bannerMs'] as const) plan[key] = Math.round(plan[key] * tempo)
  return plan
}

/** One broken-off piece, in unit-square coordinates, and how it falls (distances in squares). */
export interface Shard { points: [number, number][]; dx: number; dy: number; spin: number; late: number }

/** Cut a square into jagged pieces around an off-centre point of impact. */
export function shards(rnd: () => number = Math.random): Shard[] {
  const hit: [number, number] = [0.35 + rnd() * 0.3, 0.3 + rnd() * 0.3]
  const corners: [number, number][] = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]]
  const rim = corners.map(([x, y]): [number, number] => (x === 0.5 ? [x + (rnd() - 0.5) * 0.3, y] : y === 0.5 ? [x, y + (rnd() - 0.5) * 0.3] : [x, y]))
  // A jagged ring between the impact and the edge gives two bands of rubble.
  const ring = rim.map(([x, y]): [number, number] => { const u = 0.4 + rnd() * 0.25; return [hit[0] + (x - hit[0]) * u, hit[1] + (y - hit[1]) * u] })
  const out: Shard[] = []
  const piece = (points: [number, number][]) => {
    const cx = points.reduce((n, p) => n + p[0], 0) / points.length, cy = points.reduce((n, p) => n + p[1], 0) / points.length
    out.push({ points, dx: (cx - hit[0]) * (0.35 + rnd() * 0.5), dy: 0.25 + rnd() * 0.35 + (1 - cy) * 0.35, spin: (rnd() - 0.5) * 2.4, late: (1 - cy) * 0.12 + rnd() * 0.08 })
  }
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length
    piece([hit, ring[i]!, ring[j]!])
    piece([ring[i]!, rim[i]!, rim[j]!, ring[j]!])
  }
  return out
}

/** Fraction of the death spent cracking before anything falls. */
export const CRACK = 0.3

/** A sound (or any other timed side effect) a presenter should trigger. `at` is ms from the phase start. */
export interface Cue {
  at: number
  id: string
}

/** Cues for the impact phase (start = the moment the lunge lands). Same ids in every presenter. */
export function captureCues(plan: CapturePlan, attackId: string, deathId: string): Cue[] {
  return [
    { at: 0, id: `atk:${attackId}` },
    { at: plan.deathDelayMs, id: plan.crumble ? 'crumble' : `death:${deathId}` }, // stone does not scream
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
