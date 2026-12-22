// Marble pieces clattering onto a stone board: each line that lands is a handful of hard, uneven
// clacks with their little bounces, two armies' worth overlapping, then the kings come down heavier.
import { noise, tone, type Ctx, type Recipe } from './engine'

/** One marble foot on stone: a bright tick, the short ring of both, a little weight. */
function clack(c: Ctx, at: number, pitch: number, gain: number) {
  noise(c, { type: 'bandpass', f0: 3600 * pitch, q: 2.5, at, dur: 0.014, gain: 0.85 * gain, a: 0.0008 })
  noise(c, { type: 'bandpass', f0: 1250 * pitch, q: 6, at, dur: 0.035, gain: 0.5 * gain, a: 0.001 })
  tone(c, { f0: 2350 * pitch, f1: 2330 * pitch, at, dur: 0.055, gain: 0.08 * gain, a: 0.0008 })
  tone(c, { f0: 3890 * pitch, f1: 3860 * pitch, at, dur: 0.035, gain: 0.05 * gain, a: 0.0008 })
  tone(c, { f0: 230 * pitch, f1: 120 * pitch, at, dur: 0.04, gain: 0.2 * gain, a: 0.001 })
}

/** A piece set down hard rarely lands once: it rocks and taps again, quicker and softer. */
function settle(c: Ctx, at: number, pitch: number, gain: number) {
  let t = at, gap = 0.045 + c.rnd() * 0.035
  for (let i = 0; i < 3; i++) {
    clack(c, t, pitch * (1 + i * 0.03), gain * 0.55 ** i)
    t += gap
    gap *= 0.6
  }
}

export const marching = (lands: number[], kings: number): Recipe => (c) => {
  for (const ms of lands) for (let n = 0; n < 4; n++) settle(c, ms / 1000 + c.rnd() * 0.05, 0.75 + c.rnd() * 0.55, 0.3 + c.rnd() * 0.3)
  const at = kings / 1000
  for (const [dt, pitch] of [[0, 0.55], [0.022, 0.64]] as const) settle(c, at + dt, pitch, 1)
  noise(c, { kind: 'brown', type: 'lowpass', f0: 340, at, dur: 0.25, gain: 0.8, a: 0.001 })
  tone(c, { f0: 110, f1: 52, at, dur: 0.35, gain: 0.5, a: 0.003 })
}
