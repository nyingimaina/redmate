// Adaptive procedural soundtrack. No audio files. The Arranger is pure scheduling logic over the
// same synth helpers the sound effects use, so it renders identically live and in an
// OfflineAudioContext (tests). Two inputs steer it:
//   tension 0..1 -> layers fade in, tempo and filter brightness climb (the crescendo)
//   bias   -1..1 -> who is winning: White = bright major, rising fanfares; Black = dark minor,
//                   low choir, heavier war-drums, tritone stabs. Level = suspended/ambiguous.
import { buildChain, makeNoise, noise, tone, type Ctx } from './engine'
import { cheer, sigh, wail } from './voices'
import type { Mood } from './mood'

const mtof = (n: number) => 440 * Math.pow(2, (n - 69) / 12)
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

type Flavor = 'w' | 'b' | 'n'
const MAJ = [0, 4, 7], MIN = [0, 3, 7], SUS = [0, 7, 12]
const PROG: Record<Flavor, { root: number; q: number[] }[]> = {
  w: [{ root: 38, q: MAJ }, { root: 45, q: MAJ }, { root: 47, q: MIN }, { root: 43, q: MAJ }], // D A Bm G: heroic
  b: [{ root: 38, q: MIN }, { root: 34, q: MAJ }, { root: 43, q: MIN }, { root: 45, q: MAJ }], // Dm Bb Gm A: doom
  n: [{ root: 38, q: SUS }, { root: 45, q: SUS }, { root: 38, q: SUS }, { root: 43, q: SUS }], // open fifths: undecided
}
// Lead motifs as [step, chord-tone index, semitones above chord root].
const LEAD_W: [number, number, number][] = [[0, 0, 36], [3, 1, 36], [4, 2, 36], [8, 0, 48], [12, 2, 36], [14, 1, 40]]
const LEAD_B: [number, number, number][] = [[0, 2, 48], [4, 1, 48], [8, 0, 48], [10, 1, 36], [12, 0, 36]]

export class Arranger {
  private i = 0
  private flavor: Flavor = 'n'
  reset() { this.i = 0; this.flavor = 'n' }
  get bar() { return Math.floor(this.i / 16) }

  /** Schedule one 16th-note step at c.t0. Returns its duration in seconds. */
  step(c: Ctx, t: number, bias: number): number {
    const s = this.i % 16
    const bar = this.bar
    if (s === 0) this.flavor = bias > 0.12 ? 'w' : bias < -0.12 ? 'b' : 'n'
    const fl = this.flavor
    const chord = PROG[fl][bar % 4]!
    const bpm = 72 + 68 * t
    const sp = 60 / bpm / 4 // seconds per 16th
    const bright = 0.5 + 0.5 * Math.max(-1, Math.min(1, bias)) // 0 = dark (Black winning) .. 1 = bright (White winning)
    const at = (dt = 0) => ({ at: dt })
    const L = (lo: number, hi = lo + 0.14) => ss(lo, hi, t) // layer level
    const n = (semi: number) => mtof(chord.root + semi)
    const barDur = sp * 16

    // ---- L0 drone: always on. Root + fifth, sustained across the bar.
    if (s === 0) {
      tone(c, { type: 'sawtooth', f0: n(0), dur: barDur * 1.15, gain: 0.13, a: barDur * 0.45, filter: { type: 'lowpass', f: 240 + 900 * t } })
      tone(c, { type: 'sine', f0: n(7), dur: barDur * 1.15, gain: 0.1, a: barDur * 0.5 })
    }
    // ---- L1 pulse (heartbeat), quarters; eighths late.
    if (s % 4 === 0 && L(0.1) > 0) tone(c, { f0: n(12) * 0.95, f1: n(12) * 0.55, dur: 0.24, gain: 0.34 * L(0.1), ...at() })
    if (s % 4 === 2 && L(0.52) > 0) tone(c, { f0: n(12) * 0.95, f1: n(12) * 0.55, dur: 0.16, gain: 0.2 * L(0.52) })
    // ---- L2 arpeggio: eighths, then sixteenths.
    const dense = L(0.6, 0.72) > 0.5
    if (L(0.27) > 0 && (dense || s % 2 === 0)) {
      const seq = [0, 1, 2, 3, 2, 1]
      const k = seq[(dense ? s : s / 2) % seq.length]!
      const semi = chord.q[k % 3]! + (k >= 3 ? 12 : 0)
      if (fl === 'b') tone(c, { type: 'sawtooth', f0: n(semi + 12), dur: 0.2, gain: 0.07 * L(0.27), filter: { type: 'lowpass', f: 900 + 1400 * t } })
      else tone(c, { type: 'triangle', f0: n(semi + 24), dur: 0.2, gain: 0.1 * L(0.27) * (0.7 + 0.5 * bright) })
    }
    // ---- L3 strings / choir pad, one swell per bar.
    if (s === 0 && L(0.36) > 0) {
      const g = 0.055 * L(0.36)
      for (const q of chord.q) {
        for (const det of [0.996, 1.004]) tone(c, { type: 'sawtooth', f0: n(q + 24) * det, dur: barDur * 1.1, gain: g, a: barDur * 0.5, filter: { type: 'lowpass', f: 500 + 2600 * t * (0.6 + 0.8 * bright) } })
      }
      if (fl === 'b') for (const q of chord.q) tone(c, { type: 'triangle', f0: n(q + 36), dur: barDur * 1.1, gain: g * 1.3, a: barDur * 0.55, vib: { rate: 5.2, depth: 3 }, filter: { type: 'bandpass', f: 850, q: 1.4 } })
    }
    // ---- L4 drums.
    const drums = L(0.48)
    if (drums > 0) {
      if (s === 0 || s === 8 || (s === 10 && t > 0.75)) tone(c, { f0: 130, f1: 38, dur: 0.3, gain: 0.5 * drums })
      if (fl === 'b' && (s === 0 || s === 6) && t > 0.55) { tone(c, { f0: 82, f1: 42, dur: 0.55, gain: 0.45 * L(0.55) }); noise(c, { type: 'lowpass', f0: 600, f1: 120, dur: 0.3, gain: 0.25 * L(0.55) }) } // war drum
      if ((s === 4 || s === 12) && L(0.6) > 0) { noise(c, { type: 'bandpass', f0: 1900, q: 0.9, dur: 0.16, gain: 0.34 * L(0.6) }); tone(c, { f0: 210, f1: 150, dur: 0.1, gain: 0.2 * L(0.6) }) }
      if (L(0.7) > 0 && (s % 2 === 0 || t > 0.9)) noise(c, { type: 'highpass', f0: 7500, dur: 0.045, gain: 0.12 * L(0.7) })
      // Snare roll leading into every 4th bar: the "something is about to happen" build.
      if (bar % 4 === 3 && s >= 8 && L(0.66) > 0) noise(c, { type: 'bandpass', f0: 2000, q: 0.9, dur: 0.1, gain: (0.12 + 0.03 * (s - 8)) * L(0.66) })
    }
    // ---- L5 lead: fanfare (White) / dirge (Black).
    if (L(0.66) > 0 && fl !== 'n') {
      const mot = fl === 'w' ? LEAD_W : LEAD_B
      for (const [ms, qi, semi] of mot) {
        if (ms !== s) continue
        if (fl === 'w') tone(c, { type: 'sawtooth', f0: n(chord.q[qi]! + semi - 36 + 36), dur: 0.34, gain: 0.1 * L(0.66), a: 0.015, filter: { type: 'lowpass', f: 1800 + 2600 * t } })
        else tone(c, { type: 'square', f0: n(chord.q[qi]! + semi - 36 + 24), dur: 0.42, gain: 0.07 * L(0.66), a: 0.02, vib: { rate: 5.5, depth: 5 }, filter: { type: 'lowpass', f: 1300 + 900 * t } })
      }
      if (fl === 'b' && s === 14) tone(c, { type: 'sawtooth', f0: n(6 + 36), dur: 0.22, gain: 0.07 * L(0.66), filter: { type: 'lowpass', f: 2200 } }) // tritone stab
    }
    // ---- L6 riser + crash close to the end.
    if (L(0.84) > 0) {
      if (s === 0 && bar % 2 === 0) noise(c, { type: 'highpass', f0: 5200, dur: 1.7, gain: 0.22 * L(0.84) })
      if (s === 0 && bar % 4 === 3) noise(c, { type: 'bandpass', f0: 420, f1: 7500, q: 1.2, dur: barDur, gain: 0.22 * L(0.84), a: barDur * 0.8 })
    }
    this.i++
    return sp
  }
}

/** What is left on the board when the game ends; scales the crowd. */
export interface FinaleCounts { winners: number; losers: number }

/**
 * The ending, in beats: a hit as the mating move lands, a breath of silence, then the winner's pieces
 * cheer while the loser's wail beneath it, and finally a short fanfare (or dirge) on top.
 */
export function finale(c: Ctx, result: 'w' | 'b' | 'draw', counts: FinaleCounts = { winners: 8, losers: 4 }) {
  const root = 38
  const n = (semi: number) => mtof(root + semi)
  // Beat 1: the hit.
  noise(c, { type: 'highpass', f0: 4500, dur: 2.0, gain: 0.42 }) // crash
  tone(c, { f0: 110, f1: 32, dur: 0.9, gain: 0.95 }) // boom
  for (let i = 0; i < 5; i++) tone(c, { f0: 115 - i * 5, f1: 45, at: i * 0.06, dur: 0.35, gain: 0.3 }) // timpani flam
  const crowd = 0.55 // Beat 2 (silence) is the gap between the hit's tail and the crowd
  if (result === 'draw') {
    sigh(c, counts.winners + counts.losers, crowd)
    for (const q of [0, 7, 12, 19]) tone(c, { type: 'triangle', f0: n(q + 36), at: crowd + 0.2, dur: 4, gain: 0.09, a: 0.5 })
    return
  }
  cheer(c, counts.winners, crowd)
  wail(c, counts.losers, crowd + 0.1)
  // Beat 3: the fanfare / dirge, entering as the crowd peaks.
  const f = crowd + 0.9
  if (result === 'w') {
    for (const q of [0, 4, 7, 12, 16]) for (const det of [0.996, 1.004]) tone(c, { type: 'sawtooth', f0: n(q + 36) * det, at: f, dur: 4.2, gain: 0.04, a: 0.25, filter: { type: 'lowpass', f: 3800 } })
    for (const [at, semi] of [[0, 48], [0.28, 52], [0.56, 55], [0.95, 60]] as const) tone(c, { type: 'sawtooth', f0: n(semi + 12), at: f + at, dur: 1.1, gain: 0.07, a: 0.02, filter: { type: 'lowpass', f: 4200 } })
  } else {
    for (const q of [0, 3, 7, 12]) for (const det of [0.994, 1.006]) tone(c, { type: 'sawtooth', f0: n(q + 24) * det, at: f, dur: 4.6, gain: 0.05, a: 0.5, filter: { type: 'lowpass', f: 900 } })
    for (const q of [0, 3, 7]) tone(c, { type: 'triangle', f0: n(q + 36), at: f, dur: 4.6, gain: 0.06, a: 0.7, vib: { rate: 5, depth: 3 }, filter: { type: 'bandpass', f: 800, q: 1.4 } })
    tone(c, { f0: 82, f1: 40, at: f + 0.05, dur: 1.4, gain: 0.6 })
  }
}

/** Live player: lookahead scheduler over the Arranger, smoothing tension so swells feel like crescendos. */
export class Music {
  enabled = true
  volume = 0.45
  private ac?: AudioContext
  private master?: GainNode
  private duckG?: GainNode
  private bus?: GainNode
  private noiseBufs?: { white: AudioBuffer; brown: AudioBuffer }
  private arr = new Arranger()
  private cur = { t: 0.08, b: 0 }
  private target = { t: 0.08, b: 0 }
  private nextT = 0
  private timer?: ReturnType<typeof setInterval>
  private wants = false
  private ended = false

  unlock() {
    if (!this.ac) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      // 'playback' latency = a bigger output buffer: far fewer underruns (crackle) on phones
      const ac = (this.ac = new AC({ latencyHint: 'playback' }))
      this.master = ac.createGain()
      this.duckG = ac.createGain()
      this.bus = ac.createGain()
      this.noiseBufs = makeNoise(ac)
      const chain = buildChain(ac, this.master)
      this.master.connect(ac.destination)
      this.bus.connect(this.duckG)
      this.duckG.connect(chain.input)
      // A small reverb (generated impulse) gives it a hall to live in.
      const conv = ac.createConvolver()
      const len = Math.floor(ac.sampleRate * 1.4)
      const ir = ac.createBuffer(2, len, ac.sampleRate)
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6) }
      conv.buffer = ir
      const wet = ac.createGain()
      wet.gain.value = 0.28
      this.bus.connect(conv); conv.connect(wet); wet.connect(this.duckG)
    }
    void this.ac.resume()
    this.syncVolume()
    this.pump()
  }

  syncVolume() {
    if (this.master) this.master.gain.value = this.enabled ? this.volume : 0
    if (this.enabled) this.pump(); else this.halt()
  }

  /** New game: back to a quiet, undecided opening. */
  start() {
    this.arr.reset()
    this.cur = { t: 0.08, b: 0 }
    this.target = { t: 0.08, b: 0 }
    this.ended = false
    this.wants = true
    if (this.ac) { this.master && (this.master.gain.cancelScheduledValues(this.ac.currentTime), this.syncVolume()); this.nextT = this.ac.currentTime + 0.1 }
    this.pump()
  }

  update(m: Mood) {
    this.target = { t: m.tension, b: m.bias }
  }

  /** Duck the music under a fatality so the sound effect stays clear. */
  duck(ms: number) {
    if (!this.ac || !this.duckG) return
    const t = this.ac.currentTime
    this.duckG.gain.cancelScheduledValues(t)
    this.duckG.gain.setTargetAtTime(0.4, t, 0.03)
    this.duckG.gain.setTargetAtTime(1, t + ms / 1000, 0.35)
  }

  end(result: 'w' | 'b' | 'draw', counts?: FinaleCounts) {
    if (this.ended || !this.ac || !this.bus || !this.master || !this.noiseBufs || this.ac.state !== 'running') { this.ended = true; return }
    this.ended = true
    this.halt()
    const t0 = this.ac.currentTime + 0.1
    finale({ ac: this.ac, out: this.bus, t0, p: 1, rnd: Math.random, ...this.noiseBufs }, result, counts)
    // The crowd is the event now: lift the film's duck, and play well above the level of the music.
    const level = this.enabled ? Math.min(0.85, this.volume * 2) : 0
    const now = this.ac.currentTime
    this.duckG?.gain.cancelScheduledValues(now)
    this.duckG?.gain.setValueAtTime(1, now)
    const g = this.master.gain
    g.cancelScheduledValues(now)
    g.setValueAtTime(level, now)
    g.setValueAtTime(level, t0 + 5.5)
    g.linearRampToValueAtTime(0, t0 + 9.5) // let the chord ring, then fade out
  }

  private pump() {
    if (!this.wants || !this.enabled || !this.ac || this.ended || this.timer) return
    if (this.nextT < this.ac.currentTime) this.nextT = this.ac.currentTime + 0.1
    this.timer = setInterval(() => this.tick(), 100)
  }
  private halt() {
    if (this.timer) clearInterval(this.timer)
    this.timer = undefined
  }

  private tick() {
    const ac = this.ac
    if (!ac || !this.bus || !this.noiseBufs || ac.state !== 'running') return
    while (this.nextT < ac.currentTime + 0.5) {
      this.cur.t += (this.target.t - this.cur.t) * 0.045 // ~10 s to settle: a swell, not a switch
      this.cur.b += (this.target.b - this.cur.b) * 0.08
      const dt = this.arr.step({ ac, out: this.bus, t0: this.nextT, p: 1, rnd: Math.random, ...this.noiseBufs }, this.cur.t, this.cur.b)
      this.nextT += dt
    }
  }
}
