// Chess clocks. Pure: the caller supplies "now", so tests and the relay server share these rules.
import type { Color } from './types'

export interface TimeControl { base: number; inc: number } // milliseconds

/** The controls players know, as "minutes+seconds added per move". '' is an untimed game. */
export const CONTROLS: { id: string; label: string }[] = [
  { id: '', label: 'No clock' },
  { id: '1+0', label: 'Bullet · 1 min' },
  { id: '3+2', label: 'Blitz · 3 min +2s' },
  { id: '5+0', label: 'Blitz · 5 min' },
  { id: '10+0', label: 'Rapid · 10 min' },
  { id: '15+10', label: 'Rapid · 15 min +10s' },
  { id: '30+0', label: 'Classical · 30 min' },
]

export function parseControl(id: unknown): TimeControl | undefined {
  if (typeof id !== 'string' || !id || !CONTROLS.some((c) => c.id === id)) return undefined
  const [m, s] = id.split('+').map(Number)
  return { base: m! * 60_000, inc: s! * 1000 }
}

export interface ClockState { w: number; b: number; running: Color | null }

export class ChessClock {
  private left: Record<Color, number>
  private side: Color | null = null
  private since = 0

  constructor(readonly control: TimeControl, private now: () => number = () => Date.now()) {
    this.left = { w: control.base, b: control.base }
  }

  remaining(c: Color) {
    return Math.max(0, this.left[c] - (this.side === c ? this.now() - this.since : 0))
  }

  start(c: Color) {
    this.stop()
    this.side = c
    this.since = this.now()
  }

  /** Halt without awarding anything (an animation is playing, or the game ended). */
  stop() {
    if (this.side) this.left[this.side] = this.remaining(this.side)
    this.side = null
  }

  /** `c` completed a move: stop and add the increment. */
  moved(c: Color) {
    if (this.side === c) this.stop()
    this.left[c] += this.control.inc
  }

  state(): ClockState {
    return { w: this.remaining('w'), b: this.remaining('b'), running: this.side }
  }

  /** Adopt another clock's figures (the online relay is the official timekeeper). */
  sync(s: ClockState) {
    this.left = { w: s.w, b: s.b }
    this.side = s.running
    this.since = this.now()
  }
}

/** "4:05", or "9.4" in the last ten seconds. */
export function formatClock(ms: number) {
  if (ms < 10_000) return (Math.floor(ms / 100) / 10).toFixed(1)
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
