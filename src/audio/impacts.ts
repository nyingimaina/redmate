// Hit sounds matched to what did the hitting. Procedural like the rest, so nothing to download.
// `wet` adds the flesh layers; gore Off leaves only the clean weapon sounds.
import { type Ctx, noise, tone } from './engine'

export type ImpactKind = 'blade' | 'polearm' | 'blunt' | 'arrow' | 'gun' | 'unarmed'

const later = (c: Ctx, s: number): Ctx => ({ ...c, t0: c.t0 + s })

/** Soft wet squelch: low-passed noise that wobbles, with a few small droplets. */
function squish(c: Ctx, gain = 1) {
  noise(c, { kind: 'brown', type: 'lowpass', f0: 900, f1: 180, q: 6, dur: 0.34, gain: 0.9 * gain, a: 0.012, tremolo: { rate: 27, depth: 0.9 } })
  noise(c, { type: 'bandpass', f0: 1500, f1: 420, q: 4, at: 0.02, dur: 0.2, gain: 0.3 * gain, tremolo: { rate: 41, depth: 1 } })
  for (let i = 0; i < 4; i++) tone(c, { f0: 320 + c.rnd() * 340, f1: 90, at: 0.05 + c.rnd() * 0.22, dur: 0.05, gain: 0.16 * gain })
}

/** Bone: a sharp snap, then a couple of smaller splinters. */
function crack(c: Ctx, gain = 1) {
  for (const [at, g] of [[0, 1], [0.028, 0.55], [0.064, 0.35]] as const) {
    noise(c, { type: 'highpass', f0: 1700 + c.rnd() * 900, at, dur: 0.028, gain: 0.95 * g * gain, a: 0.001 })
    tone(c, { type: 'square', f0: 620 + c.rnd() * 300, f1: 150, at, dur: 0.035, gain: 0.3 * g * gain, a: 0.001 })
  }
}

const thud = (c: Ctx, gain = 1) => {
  tone(c, { f0: 135, f1: 38, dur: 0.3, gain: 1.0 * gain, a: 0.003 })
  noise(c, { kind: 'brown', type: 'lowpass', f0: 420, dur: 0.18, gain: 0.8 * gain, a: 0.002 })
}

export function impactSound(c: Ctx, kind: ImpactKind, wet: boolean) {
  if (kind === 'blade') {
    noise(c, { type: 'bandpass', f0: 5200, f1: 1900, q: 3, dur: 0.14, gain: 0.55, a: 0.004 }) // the slice
    tone(c, { type: 'triangle', f0: 2450, f1: 2300, dur: 0.4, gain: 0.1 }) // steel ring
    thud(c, 0.45)
    if (wet) squish(later(c, 0.05))
  } else if (kind === 'polearm') {
    noise(c, { type: 'bandpass', f0: 2400, f1: 500, q: 2, dur: 0.09, gain: 0.7, a: 0.002 }) // puncture
    thud(c, 0.7)
    if (wet) squish(later(c, 0.03), 0.85)
  } else if (kind === 'blunt') {
    thud(c, 1.1)
    crack(later(c, 0.008))
    if (wet) squish(later(c, 0.07), 0.5)
  } else if (kind === 'arrow') {
    noise(c, { type: 'highpass', f0: 2600, dur: 0.025, gain: 0.5, a: 0.001 })
    tone(c, { type: 'triangle', f0: 190, f1: 130, dur: 0.28, gain: 0.45, vib: { rate: 34, depth: 26 } }) // quivering shaft
    thud(c, 0.55)
    if (wet) squish(later(c, 0.02), 0.6)
  } else if (kind === 'gun') { // the bullet arriving; the shot itself is gunshot()
    noise(c, { type: 'highpass', f0: 3000, dur: 0.02, gain: 0.6, a: 0.001 })
    thud(c, 0.8)
    if (wet) { crack(c, 0.4); squish(later(c, 0.015), 0.8) }
  } else {
    thud(c, 0.9)
    crack(later(c, 0.012), 0.55)
  }
}

/** Blade on blade: a hard click, then two clashing rings that die away. */
export function clang(c: Ctx) {
  noise(c, { type: 'highpass', f0: 3500, dur: 0.03, gain: 0.9, a: 0.001 })
  for (const [f, g] of [[1180, 0.22], [1730, 0.18], [2930, 0.12], [4210, 0.07]] as const) tone(c, { type: 'triangle', f0: f * (0.96 + c.rnd() * 0.08), f1: f * 0.985, dur: 0.55, gain: g, a: 0.001 })
  thud(c, 0.25)
}

export function swoosh(c: Ctx) {
  noise(c, { type: 'bandpass', f0: 500, f1: 2600, q: 2.5, dur: 0.24, gain: 0.4, a: 0.09 })
}

export function gunshot(c: Ctx) {
  noise(c, { type: 'highpass', f0: 900, dur: 0.05, gain: 1.4, a: 0.001 })
  noise(c, { type: 'lowpass', f0: 3200, f1: 300, dur: 0.45, gain: 1.1, a: 0.001 })
  tone(c, { f0: 160, f1: 34, dur: 0.35, gain: 1.1, a: 0.001 })
  noise(c, { kind: 'brown', type: 'lowpass', f0: 700, f1: 200, at: 0.12, dur: 1.3, gain: 0.45, a: 0.05 }) // echo
}

export function bowRelease(c: Ctx) {
  tone(c, { type: 'triangle', f0: 240, f1: 90, dur: 0.16, gain: 0.5, a: 0.001 })
  noise(c, { type: 'bandpass', f0: 1400, f1: 3200, q: 2, at: 0.02, dur: 0.22, gain: 0.25 })
}

/** A body in kit hitting the floor, then drips. */
export function bodyFall(c: Ctx, wet: boolean) {
  thud(c, 1)
  thud(later(c, 0.13), 0.45)
  for (let i = 0; i < 6; i++) noise(c, { type: 'bandpass', f0: 1800 + c.rnd() * 2600, q: 9, at: 0.02 + c.rnd() * 0.3, dur: 0.05, gain: 0.22 })
  if (wet) for (let i = 0; i < 7; i++) tone(c, { f0: 500 + c.rnd() * 500, f1: 180, at: 0.3 + c.rnd() * 0.9, dur: 0.045, gain: 0.1 })
}
