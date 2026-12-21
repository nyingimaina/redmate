// Formant "voices": a buzzing source run through three vowel resonances, i.e. non-verbal human
// sounds (whoo / ahh / ooh) with zero assets. Deliberately non-lexical and not tied to any culture:
// no words, no chants, no region-specific calls. A recorded voice bank can replace this later behind
// the same two entry points (cheer / wail).
import { noise, type Ctx } from './engine'

/** Phones get fewer simultaneous voices: each one is an oscillator plus three filters. */
const LITE = typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)
const CROWD = LITE ? 0.6 : 1

type Vowel = [number, number, number]
export const VOWEL: Record<string, Vowel> = {
  a: [800, 1150, 2800],
  o: [500, 800, 2600],
  u: [350, 600, 2700],
  i: [300, 2300, 3000],
  e: [530, 1840, 2480],
  ae: [690, 1660, 2490],
}

export interface VoiceOpts {
  f0: number
  f1?: number
  at: number
  dur: number
  gain: number
  from: Vowel
  to?: Vowel
  a?: number
  vib?: { rate: number; depth: number } // depth in Hz
  breath?: number // 0..1 noise through the same formants
}

export function voice(c: Ctx, o: VoiceOpts) {
  const t = c.t0 + o.at
  const ac = c.ac
  const osc = ac.createOscillator()
  osc.type = 'sawtooth'
  osc.frequency.setValueAtTime(o.f0 * c.p, t)
  if (o.f1) osc.frequency.linearRampToValueAtTime(o.f1 * c.p, t + o.dur)
  if (o.vib) {
    const lfo = ac.createOscillator()
    const lg = ac.createGain()
    lfo.frequency.value = o.vib.rate
    lg.gain.setValueAtTime(o.vib.depth * 0.3 * c.p, t)
    lg.gain.linearRampToValueAtTime(o.vib.depth * c.p, t + o.dur * 0.6) // vibrato deepens as the voice strains
    lfo.connect(lg); lg.connect(osc.frequency)
    lfo.start(t); lfo.stop(t + o.dur + 0.1)
  }
  const soft = ac.createBiquadFilter() // tame the saw's harsh top end (and its aliasing on low sample rates)
  soft.type = 'lowpass'; soft.frequency.value = 3800; soft.Q.value = 0.5
  osc.connect(soft)
  const sum = ac.createGain()
  const env = ac.createGain()
  const a = o.a ?? 0.06
  env.gain.setValueAtTime(0.0001, t)
  env.gain.linearRampToValueAtTime(o.gain, t + a)
  env.gain.exponentialRampToValueAtTime(0.0001, t + o.dur)
  sum.connect(env); env.connect(c.out)
  const weights = [1, 0.6, 0.32]
  let breathBus: GainNode | undefined
  if (o.breath) {
    const src = ac.createBufferSource()
    src.buffer = c.white; src.loop = true
    breathBus = ac.createGain()
    breathBus.gain.value = o.breath * 2.2
    src.connect(breathBus)
    src.start(t, c.rnd() * 1.5); src.stop(t + o.dur + 0.1)
  }
  const qs = [4.5, 5.5, 6.5] // moderate resonance: high Q rings and sounds like a croak
  for (let i = 0; i < 3; i++) {
    const f = ac.createBiquadFilter()
    f.type = 'bandpass'
    f.Q.value = qs[i]!
    f.frequency.setValueAtTime(o.from[i]!, t)
    if (o.to) f.frequency.linearRampToValueAtTime(o.to[i]!, t + o.dur)
    const g = ac.createGain()
    g.gain.value = weights[i]!
    soft.connect(f)
    if (breathBus) breathBus.connect(f)
    f.connect(g); g.connect(sum)
  }
  osc.start(t)
  osc.stop(t + o.dur + 0.1)
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))

/** A cheering crowd. `n` is how many pieces the winner has left: a rout roars, a squeaker whoops raggedly. */
export function cheer(c: Ctx, n: number, at = 0) {
  const voices = clamp(Math.round((2 + n * 0.8) * CROWD), 3, 14)
  const g = 0.55 / Math.pow(voices, 0.35) // gentler than 1/sqrt(n) so a big army audibly out-roars a small one
  for (let i = 0; i < voices; i++) {
    const low = c.rnd() < 0.5
    const f0 = low ? 100 + c.rnd() * 40 : 190 + c.rnd() * 70
    const start = at + c.rnd() * 0.55
    const dur = 0.65 + c.rnd() * 0.75
    // "whoo!": starts closed (u), opens up (o/a) while the pitch jumps and then settles.
    voice(c, { f0, f1: f0 * (1.25 + c.rnd() * 0.25), at: start, dur: dur * 0.45, gain: g, from: VOWEL.u!, to: c.rnd() < 0.5 ? VOWEL.o! : VOWEL.a!, a: 0.05, vib: { rate: 6 + c.rnd() * 1.5, depth: f0 * 0.012 }, breath: 0.2 })
    voice(c, { f0: f0 * 1.3, f1: f0 * 1.1, at: start + dur * 0.42, dur: dur * 0.6, gain: g * 0.8, from: VOWEL.a!, to: VOWEL.o!, a: 0.04, vib: { rate: 6, depth: f0 * 0.015 }, breath: 0.25 })
  }
  // The roar of the crowd and a scatter of hand claps.
  noise(c, { type: 'bandpass', f0: 1300, f1: 900, q: 0.6, at, dur: 2.4, gain: 0.1 + Math.min(0.12, voices * 0.01), a: 0.5 })
  for (let i = 0; i < Math.round(voices * 3 * CROWD); i++) noise(c, { type: 'bandpass', f0: 1800 + c.rnd() * 2500, q: 1.4, at: at + 0.4 + c.rnd() * 1.6, dur: 0.045, gain: 0.07 + c.rnd() * 0.05 })
}

/** A keening lament. `n` is how many pieces the loser has left; each voice sags and cracks as it falls. */
export function wail(c: Ctx, n: number, at = 0) {
  const voices = clamp(Math.round((2 + n * 0.6) * CROWD), 2, 9)
  const g = 0.45 / Math.pow(voices, 0.35)
  for (let i = 0; i < voices; i++) {
    const high = c.rnd() < 0.55
    const f0 = high ? 330 + c.rnd() * 170 : 170 + c.rnd() * 60
    const start = at + 0.15 + c.rnd() * 0.9
    const dur = 1.5 + c.rnd() * 1.1
    voice(c, { f0, f1: f0 * (0.55 + c.rnd() * 0.12), at: start, dur, gain: g, from: VOWEL.a!, to: VOWEL.o!, a: 0.45, vib: { rate: 5 + c.rnd(), depth: f0 * 0.035 }, breath: 0.32 })
    if (c.rnd() < 0.5) voice(c, { f0: f0 * 0.75, f1: f0 * 0.4, at: start + dur * 0.55, dur: 0.9, gain: g * 0.7, from: VOWEL.o!, to: VOWEL.u!, a: 0.15, vib: { rate: 6.5, depth: f0 * 0.04 }, breath: 0.4 }) // a second, broken sob
  }
  noise(c, { type: 'bandpass', f0: 700, f1: 400, q: 0.8, at, dur: 2.6, gain: 0.06, a: 0.8 }) // breath of a grieving crowd
}

/** A shared exhale for a draw: both armies deflate, nobody cheers. */
export function sigh(c: Ctx, n: number, at = 0) {
  const voices = clamp(Math.round(2 + n * 0.4), 3, 8)
  for (let i = 0; i < voices; i++) {
    const f0 = (c.rnd() < 0.5 ? 130 : 230) + c.rnd() * 40
    voice(c, { f0, f1: f0 * 0.8, at: at + c.rnd() * 0.5, dur: 1.2 + c.rnd() * 0.6, gain: 0.3 / Math.sqrt(voices), from: VOWEL.a!, to: VOWEL.o!, a: 0.3, breath: 0.5 })
  }
}
