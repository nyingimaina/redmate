// The time-pressure layer: a clock tick that quickens as time runs out, with a heartbeat under the
// last ten seconds. It sits on top of the adaptive music instead of being a second tune.
import { tone, type Recipe } from './engine'

export const tick = (urgent: boolean): Recipe => (c) => {
  tone(c, { type: 'square', f0: urgent ? 2100 : 1650, f1: urgent ? 1900 : 1500, dur: 0.03, gain: urgent ? 0.22 : 0.14, a: 0.001 })
  if (!urgent) return
  tone(c, { f0: 85, f1: 45, dur: 0.16, gain: 0.9 })
  tone(c, { f0: 75, f1: 40, at: 0.14, dur: 0.18, gain: 0.6 })
}

/** Gap between ticks, or undefined while there is no pressure yet. Shorter games start later. */
export function tickGap(remaining: number, base: number): number | undefined {
  const from = Math.min(30_000, base * 0.2)
  if (remaining > from || remaining <= 0) return undefined
  return Math.max(300, 250 + 750 * (remaining / from))
}
