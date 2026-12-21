// One recipe per finisher id (core/finishers.ts) + a move click. Attack recipes are the ATTACKER's
// sound (cue "atk:<id>", fired at impact); death recipes are the VICTIM's (cue "death:<id>", fired
// when the death animation starts). Kept in the same vocabulary as the visuals: slash = whoosh+ring,
// crush = grinding, hex = eerie detuned drone, and so on.
import { noise, tone, type Ctx, type Recipe } from './engine'

// ---- building blocks ----
const whoosh = (c: Ctx, at: number, dur: number, f0: number, f1: number, gain = 0.5) =>
  noise(c, { type: 'bandpass', f0, f1, q: 1.3, at, dur, gain, a: dur * 0.55 })
const thud = (c: Ctx, at: number, f0 = 140, f1 = 42, dur = 0.3, gain = 0.9) => {
  tone(c, { f0, f1, at, dur, gain })
  noise(c, { type: 'lowpass', f0: 1100, f1: 120, at, dur: dur * 0.6, gain: gain * 0.55 })
}
const squelch = (c: Ctx, at: number, dur = 0.3, gain = 0.35) =>
  noise(c, { type: 'bandpass', f0: 280, f1: 950, q: 7, at, dur, gain, tremolo: { rate: 21, depth: 0.85 } })
const crack = (c: Ctx, at: number, gain = 0.5) => noise(c, { type: 'highpass', f0: 3500, at, dur: 0.05, gain })
const ring = (c: Ctx, at: number, f: number, dur: number, gain: number) => tone(c, { f0: f, at, dur, gain })
const pops = (c: Ctx, at: number, n: number, span: number, f0: number, f1: number, gain: number) => {
  for (let i = 0; i < n; i++) noise(c, { type: 'bandpass', f0: f0 + c.rnd() * (f1 - f0), q: 3, at: at + c.rnd() * span, dur: 0.05 + c.rnd() * 0.05, gain: gain * (0.5 + c.rnd() * 0.5) })
}

export const RECIPES: Record<string, Recipe> = {
  // =============== ATTACKS (blade) ===============
  'atk:slash': (c) => { whoosh(c, 0, 0.2, 900, 3600); crack(c, 0.17, 0.4); ring(c, 0.17, 2400, 0.55, 0.12); ring(c, 0.17, 3170, 0.4, 0.08); squelch(c, 0.19, 0.18, 0.2) },
  'atk:sever': (c) => { whoosh(c, 0, 0.22, 700, 3200, 0.55); thud(c, 0.2, 150, 60, 0.18, 0.8); squelch(c, 0.22, 0.4, 0.45); thud(c, 0.5, 95, 45, 0.25, 0.6) },
  'atk:cleave': (c) => { whoosh(c, 0, 0.28, 300, 1500, 0.55); thud(c, 0.27, 120, 42, 0.32, 1); crack(c, 0.27, 0.55); squelch(c, 0.3, 0.25, 0.3) },
  // =============== ATTACKS (blunt) ===============
  'atk:crush': (c) => { noise(c, { kind: 'brown', type: 'lowpass', f0: 260, f1: 70, at: 0, dur: 0.75, gain: 1, a: 0.05 }); pops(c, 0.1, 5, 0.45, 600, 2200, 0.5); tone(c, { f0: 70, f1: 38, at: 0.05, dur: 0.6, gain: 0.7 }) },
  'atk:smash': (c) => { whoosh(c, 0, 0.3, 250, 1100, 0.5); thud(c, 0.3, 95, 34, 0.5, 1); noise(c, { type: 'lowpass', f0: 3200, f1: 300, at: 0.3, dur: 0.25, gain: 0.6 }); ring(c, 0.3, 420, 0.6, 0.12) },
  'atk:rubble': (c) => { noise(c, { kind: 'brown', type: 'lowpass', f0: 160, f1: 60, dur: 1.1, gain: 1, a: 0.1 }); pops(c, 0.2, 12, 0.8, 900, 4200, 0.55); thud(c, 0.55, 80, 36, 0.4, 0.8) },
  // =============== ATTACKS (polearm) ===============
  'atk:lance': (c) => { whoosh(c, 0, 0.18, 1200, 4200, 0.5); thud(c, 0.16, 220, 90, 0.14, 0.8); noise(c, { type: 'bandpass', f0: 1800, at: 0.16, dur: 0.07, gain: 0.5 }); tone(c, { type: 'triangle', f0: 330, at: 0.18, dur: 0.6, gain: 0.14, vib: { rate: 38, depth: 12 } }) },
  'atk:pitchfork': (c) => { for (const at of [0, 0.07, 0.14]) { noise(c, { type: 'bandpass', f0: 2300, q: 2, at, dur: 0.05, gain: 0.45 }); tone(c, { f0: 180, f1: 90, at, dur: 0.07, gain: 0.5 }) } squelch(c, 0.16, 0.35, 0.4); pops(c, 0.25, 3, 0.2, 1500, 3000, 0.25) },
  'atk:stab': (c) => { noise(c, { type: 'highpass', f0: 2600, at: 0, dur: 0.05, gain: 0.55 }); tone(c, { f0: 160, f1: 85, at: 0, dur: 0.14, gain: 0.8 }); squelch(c, 0.03, 0.3, 0.4) },
  // =============== ATTACKS (ranged) ===============
  'atk:shoot': (c) => { tone(c, { type: 'sawtooth', f0: 200, f1: 85, dur: 0.28, gain: 0.35, filter: { type: 'lowpass', f: 900 } }); noise(c, { type: 'bandpass', f0: 2000, f1: 6500, q: 1.5, at: 0.02, dur: 0.12, gain: 0.45 }); thud(c, 0.14, 170, 70, 0.16, 0.75); squelch(c, 0.15, 0.2, 0.25) },
  'atk:pin': (c) => { noise(c, { type: 'bandpass', f0: 2200, f1: 7000, q: 1.5, dur: 0.1, gain: 0.45 }); thud(c, 0.1, 150, 60, 0.18, 0.8); tone(c, { type: 'triangle', f0: 520, at: 0.12, dur: 0.6, gain: 0.16, vib: { rate: 30, depth: 20 } }) },
  'atk:smite': (c) => { tone(c, { type: 'sawtooth', f0: 1400, f1: 180, dur: 0.35, gain: 0.3, vib: { rate: 55, depth: 90 }, filter: { type: 'lowpass', f: 3000 } }); for (const at of [0.05, 0.12, 0.2, 0.3]) noise(c, { type: 'highpass', f0: 4500, at, dur: 0.04, gain: 0.45 }); noise(c, { kind: 'brown', type: 'lowpass', f0: 220, f1: 60, at: 0.1, dur: 0.7, gain: 0.8 }) },
  // =============== ATTACKS (unarmed) ===============
  'atk:throttle': (c) => { noise(c, { type: 'bandpass', f0: 650, f1: 420, q: 4, dur: 0.85, gain: 0.45, a: 0.1, tremolo: { rate: 14, depth: 0.9 } }); tone(c, { type: 'sawtooth', f0: 170, f1: 120, dur: 0.8, gain: 0.18, vib: { rate: 17, depth: 18 }, filter: { type: 'lowpass', f: 700 } }); crack(c, 0.82, 0.3); thud(c, 0.83, 110, 50, 0.15, 0.4) },
  'atk:trample': (c) => { let t = 0; for (let i = 0; i < 7; i++) { thud(c, t, 110, 55, 0.14, 0.7 - i * 0.03); t += 0.17 - i * 0.012 } pops(c, 0.7, 4, 0.2, 700, 1800, 0.4) },
  'atk:hex': (c) => { tone(c, { f0: 332, f1: 250, dur: 0.95, gain: 0.2, a: 0.15, vib: { rate: 6, depth: 6 } }); tone(c, { f0: 349, f1: 262, dur: 0.95, gain: 0.2, a: 0.15, vib: { rate: 5.4, depth: 7 } }); tone(c, { f0: 82, dur: 1, gain: 0.35, a: 0.2 }); noise(c, { type: 'bandpass', f0: 2500, f1: 7000, q: 6, dur: 0.9, gain: 0.25, a: 0.3, tremolo: { rate: 9, depth: 0.8 } }) },
  // =============== DEATHS ===============
  'death:splat': (c) => { noise(c, { type: 'lowpass', f0: 1400, f1: 250, dur: 0.16, gain: 1.3 }); squelch(c, 0.03, 0.35, 0.85); for (const at of [0.28, 0.4, 0.55]) tone(c, { f0: 850, f1: 280, at, dur: 0.07, gain: 0.35 }) },
  'death:burst': (c) => { tone(c, { f0: 320, f1: 55, dur: 0.18, gain: 0.7 }); noise(c, { type: 'lowpass', f0: 3200, f1: 200, dur: 0.4, gain: 0.8 }); squelch(c, 0.05, 0.45, 0.55); pops(c, 0.3, 5, 0.3, 700, 2000, 0.3) },
  'death:unhorse': (c) => { tone(c, { type: 'sawtooth', f0: 620, f1: 950, dur: 0.22, gain: 0.3, vib: { rate: 24, depth: 40 }, filter: { type: 'bandpass', f: 1200, q: 2 } }); tone(c, { type: 'sawtooth', f0: 950, f1: 430, at: 0.2, dur: 0.38, gain: 0.3, vib: { rate: 20, depth: 40 }, filter: { type: 'bandpass', f: 1100, q: 2 } }); thud(c, 0.55, 90, 36, 0.4, 0.85); pops(c, 0.62, 4, 0.3, 800, 2400, 0.3) },
  'death:ragdoll': (c) => { whoosh(c, 0, 0.35, 400, 2400, 0.4); tone(c, { type: 'square', f0: 700, f1: 380, at: 0.02, dur: 0.22, gain: 0.12, filter: { type: 'lowpass', f: 1800 } }); thud(c, 0.42, 120, 50, 0.2, 0.75); thud(c, 0.62, 105, 45, 0.18, 0.55); thud(c, 0.76, 90, 40, 0.16, 0.38) },
  'death:dissolve': (c) => { noise(c, { type: 'highpass', f0: 4000, dur: 1, gain: 0.35, a: 0.05, tremolo: { rate: 38, depth: 1 } }); pops(c, 0, 14, 0.9, 1500, 5000, 0.3); for (let i = 0; i < 6; i++) tone(c, { f0: 200 + c.rnd() * 300, f1: 90, at: c.rnd() * 0.8, dur: 0.1, gain: 0.15 }) },
  'death:unfrock': (c) => { for (const [f, g] of [[392, 0.2], [494, 0.18], [587, 0.16]] as const) tone(c, { f0: f, f1: f * 1.5, dur: 1.1, gain: g, a: 0.3, vib: { rate: 5.5, depth: f * 0.012 } }); for (const [at, f] of [[0.55, 1568], [0.7, 1976], [0.85, 2349]] as const) ring(c, at, f, 0.6, 0.1) },
  'death:crumble': (c) => { noise(c, { kind: 'brown', type: 'lowpass', f0: 180, f1: 70, dur: 0.9, gain: 0.8, a: 0.05 }); pops(c, 0.05, 10, 0.7, 500, 2500, 0.5); thud(c, 0.5, 85, 38, 0.3, 0.55) },
  'death:collapse': (c) => { noise(c, { kind: 'brown', type: 'lowpass', f0: 140, f1: 55, dur: 1.1, gain: 1, a: 0.1 }); thud(c, 0.2, 75, 34, 0.45, 0.95); pops(c, 0.15, 8, 0.6, 400, 1800, 0.45); thud(c, 0.55, 60, 30, 0.5, 0.9) },
  'death:scream': (c) => { tone(c, { type: 'sawtooth', f0: 900, f1: 210, dur: 0.95, gain: 0.7, a: 0.03, vib: { rate: 7, depth: 35 }, filter: { type: 'bandpass', f: 1150, q: 1.6 } }); noise(c, { type: 'bandpass', f0: 2200, q: 1, dur: 0.9, gain: 0.3 }); squelch(c, 0.92, 0.12, 0.5) },
  'death:shatter': (c) => { noise(c, { type: 'highpass', f0: 6000, dur: 0.18, gain: 0.7 }); for (let i = 0; i < 12; i++) ring(c, c.rnd() * 0.35, 2000 + c.rnd() * 4500, 0.3 + c.rnd() * 0.5, 0.07 + c.rnd() * 0.07); pops(c, 0.3, 8, 0.5, 2500, 6000, 0.25) },
  'death:dethrone': (c) => { for (const [f, g] of [[520, 0.2], [783, 0.15], [1231, 0.1], [1790, 0.07]] as const) ring(c, 0, f, 1.1, g); for (const [at, f, g] of [[0.32, 640, 0.14], [0.48, 700, 0.1], [0.6, 760, 0.07]] as const) ring(c, at, f, 0.25, g); thud(c, 0.15, 110, 50, 0.2, 0.5) },
  'death:topple': (c) => { tone(c, { type: 'sawtooth', f0: 95, f1: 62, dur: 0.6, gain: 0.25, a: 0.15, vib: { rate: 9, depth: 6 }, filter: { type: 'bandpass', f: 320, q: 3 } }); thud(c, 0.55, 70, 28, 0.6, 1); noise(c, { type: 'lowpass', f0: 1500, f1: 200, at: 0.55, dur: 0.6, gain: 0.5 }) },
  // =============== ordinary move ===============
  move: (c) => { tone(c, { f0: 720, f1: 300, dur: 0.06, gain: 0.35 }); noise(c, { type: 'bandpass', f0: 1500, q: 2, dur: 0.04, gain: 0.2 }) },
}
