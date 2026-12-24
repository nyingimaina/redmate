// The endings are mostly quiet: a lift, the air, one hard knock of wood, and what falls.
import { buildChain, makeCtx, noise, tone, type Ctx } from '../audio/engine'
import { cues, duration, type Cue, type Style } from './script'

/** Two hard things meeting: a sharp click, a few short ringing modes, and weight underneath. */
function knock(c: Ctx, gain: number, pitch = 1) {
  noise(c, { type: 'highpass', f0: 2600, dur: 0.03, gain: gain * 0.9, a: 0.001 })
  for (const [f, g, d] of [[420, 0.7, 0.16], [1130, 0.35, 0.09], [2350, 0.18, 0.05]] as const) tone(c, { type: 'sine', f0: f * pitch, f1: f * pitch * 0.96, dur: d, gain: gain * g, a: 0.001 })
  tone(c, { f0: 140 * pitch, f1: 55, dur: 0.22, gain: gain * 0.8, a: 0.002 })
}

const PLAY: Record<Cue['kind'], (c: Ctx) => void> = {
  lift: (c) => knock(c, 0.16, 1.7),
  whoosh: (c) => noise(c, { type: 'bandpass', f0: 250, f1: 1500, q: 1.6, dur: 0.46, gain: 0.3, a: 0.4 }),
  tap: (c) => knock(c, 0.3, 1.5),
  crack: (c) => {
    knock(c, 1.3, 0.85)
    for (let i = 0; i < 5; i++) noise(c, { type: 'bandpass', f0: 1400 + c.rnd() * 2600, q: 5, at: 0.004 + c.rnd() * 0.07, dur: 0.04, gain: 0.7 })
    tone(c, { f0: 72, f1: 30, dur: 0.9, gain: 0.9, a: 0.004 })
  },
  shatter: (c) => {
    PLAY.crack(c)
    for (let i = 0; i < 22; i++) tone(c, { type: 'triangle', f0: 900 + c.rnd() * 2400, at: 0.03 + c.rnd() * 0.45, dur: 0.05 + c.rnd() * 0.07, gain: 0.14, a: 0.001 })
  },
  thud: (c) => {
    tone(c, { f0: 105, f1: 42, dur: 0.35, gain: 0.8, a: 0.003 })
    noise(c, { kind: 'brown', type: 'lowpass', f0: 600, f1: 160, dur: 0.25, gain: 0.8, a: 0.002 })
    knock(c, 0.4, 0.8)
  },
  clatter: (c) => {
    let at = 0
    for (let i = 0; i < 9; i++) { // uneven, and dying away
      knock({ ...c, t0: c.t0 + at }, 0.36 * (1 - i / 11) * (0.5 + c.rnd()), 0.9 + c.rnd() * 0.9)
      at += 0.02 + c.rnd() * 0.1 * (1 + i / 5)
    }
  },
}

/** The whole soundtrack, rendered ahead so nothing is synthesised while the film plays. */
export async function renderSound(style: Style): Promise<AudioBuffer> {
  const sr = 32000
  const ac = new OfflineAudioContext(1, Math.ceil(sr * (duration(style) / 1000 + 0.8)), sr)
  const out = buildChain(ac).input
  cues(style).forEach((cue, i) => PLAY[cue.kind](makeCtx(ac, out, { t0: cue.t / 1000, seed: 41 + i })))
  return ac.startRendering()
}
