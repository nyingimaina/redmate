// Tiny procedural synth. No audio files: every sound is built from noise + oscillators + filters,
// so the game ships with zero assets and the same recipes render in a browser (live) or in an
// OfflineAudioContext (tests). Presenter-agnostic: anything that emits a cue id can use it.

export interface Ctx {
  ac: BaseAudioContext
  out: AudioNode
  t0: number
  p: number // pitch multiplier (cartoon gore plays higher)
  rnd: () => number // seeded, so a recipe renders identically in tests
  white: AudioBuffer
  brown: AudioBuffer
}
export type Recipe = (c: Ctx) => void

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function makeNoise(ac: BaseAudioContext) {
  const n = Math.floor(ac.sampleRate * 2)
  const white = ac.createBuffer(1, n, ac.sampleRate)
  const brown = ac.createBuffer(1, n, ac.sampleRate)
  const w = white.getChannelData(0), b = brown.getChannelData(0)
  const r = mulberry32(1234)
  let last = 0
  for (let i = 0; i < n; i++) {
    const x = r() * 2 - 1
    w[i] = x
    last = (last + 0.02 * x) / 1.02
    b[i] = last * 3.5
  }
  return { white, brown }
}

const FLOOR = 0.0001
function envGain(c: Ctx, t: number, dur: number, peak: number, a = 0.005) {
  const g = c.ac.createGain()
  g.gain.setValueAtTime(FLOOR, t)
  g.gain.linearRampToValueAtTime(Math.max(peak, FLOOR), t + Math.min(a, dur * 0.9))
  g.gain.exponentialRampToValueAtTime(FLOOR, t + dur)
  g.connect(c.out)
  return g
}

export interface NoiseOpts {
  kind?: 'white' | 'brown'
  type?: BiquadFilterType
  f0: number
  f1?: number
  q?: number
  at?: number
  dur: number
  gain: number
  a?: number
  tremolo?: { rate: number; depth: number }
}
export function noise(c: Ctx, o: NoiseOpts) {
  const t = c.t0 + (o.at ?? 0)
  const src = c.ac.createBufferSource()
  src.buffer = o.kind === 'brown' ? c.brown : c.white
  src.loop = true
  const f = c.ac.createBiquadFilter()
  f.type = o.type ?? 'bandpass'
  f.Q.value = o.q ?? 1
  f.frequency.setValueAtTime(Math.max(20, o.f0 * c.p), t)
  if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1 * c.p), t + o.dur)
  const g = envGain(c, t, o.dur, o.gain, o.a)
  src.connect(f)
  if (o.tremolo) {
    const trem = c.ac.createGain()
    trem.gain.value = 1 - o.tremolo.depth / 2
    const lfo = c.ac.createOscillator()
    const lg = c.ac.createGain()
    lfo.frequency.value = o.tremolo.rate
    lg.gain.value = o.tremolo.depth / 2
    lfo.connect(lg); lg.connect(trem.gain)
    lfo.start(t); lfo.stop(t + o.dur + 0.05)
    f.connect(trem); trem.connect(g)
  } else f.connect(g)
  src.start(t, c.rnd() * 1.5)
  src.stop(t + o.dur + 0.05)
}

export interface ToneOpts {
  type?: OscillatorType
  f0: number
  f1?: number
  at?: number
  dur: number
  gain: number
  a?: number
  vib?: { rate: number; depth: number } // depth in Hz
  filter?: { type: BiquadFilterType; f: number; q?: number }
}
export function tone(c: Ctx, o: ToneOpts) {
  const t = c.t0 + (o.at ?? 0)
  const osc = c.ac.createOscillator()
  osc.type = o.type ?? 'sine'
  osc.frequency.setValueAtTime(o.f0 * c.p, t)
  if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1 * c.p), t + o.dur)
  if (o.vib) {
    const lfo = c.ac.createOscillator()
    const lg = c.ac.createGain()
    lfo.frequency.value = o.vib.rate
    lg.gain.value = o.vib.depth * c.p
    lfo.connect(lg); lg.connect(osc.frequency)
    lfo.start(t); lfo.stop(t + o.dur + 0.05)
  }
  const g = envGain(c, t, o.dur, o.gain, o.a)
  if (o.filter) {
    const f = c.ac.createBiquadFilter()
    f.type = o.filter.type
    f.frequency.value = o.filter.f * c.p
    f.Q.value = o.filter.q ?? 1
    osc.connect(f); f.connect(g)
  } else osc.connect(g)
  osc.start(t)
  osc.stop(t + o.dur + 0.05)
}

/** Master chain: soft limiter so stacked layers never clip. */
export function buildChain(ac: BaseAudioContext, dest: AudioNode = ac.destination) {
  const input = ac.createGain()
  input.gain.value = 0.9
  const comp = ac.createDynamicsCompressor()
  comp.threshold.value = -14
  comp.knee.value = 12
  comp.ratio.value = 6
  comp.attack.value = 0.003
  comp.release.value = 0.15
  input.connect(comp)
  comp.connect(dest)
  return { input }
}

export function makeCtx(ac: BaseAudioContext, out: AudioNode, o: { t0?: number; p?: number; seed?: number } = {}): Ctx {
  const { white, brown } = makeNoise(ac)
  return { ac, out, t0: o.t0 ?? 0, p: o.p ?? 1, rnd: mulberry32(o.seed ?? 7), white, brown }
}

/** Live player. Browsers block audio until a user gesture, so call unlock() from one. */
export class Sfx {
  enabled = true
  volume = 0.7
  pitch = 1 // set by gore style
  level = 1 // set by gore style (Off plays quieter)
  private ac?: AudioContext
  /** The unlocked context (if any), so one-off pre-rendered tracks can play through it. */
  get context() { return this.ac }
  private master?: GainNode
  private chain?: { input: GainNode }
  private noiseBufs?: { white: AudioBuffer; brown: AudioBuffer }
  private buses = new Set<GainNode>()

  constructor(private recipes: Record<string, Recipe>) {}

  unlock() {
    if (!this.ac) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      this.ac = new AC({ latencyHint: 'playback' }) // bigger output buffer: far fewer underruns (crackle) on phones
      this.master = this.ac.createGain()
      this.master.connect(this.ac.destination)
      this.chain = buildChain(this.ac, this.master)
      this.noiseBufs = makeNoise(this.ac)
    }
    void this.ac.resume()
    this.syncVolume()
  }

  /** Start the audio if the device allows it without a tap; says whether a sound would be heard now. */
  async ready(ms = 500) {
    this.unlock()
    if (this.ac && this.ac.state !== 'running') await Promise.race([this.ac.resume(), new Promise((r) => setTimeout(r, ms))])
    return this.ac?.state === 'running'
  }

  syncVolume() {
    if (this.master) this.master.gain.value = this.enabled ? this.volume * this.level : 0
  }

  play(id: string) {
    this.run(this.recipes[id])
  }

  /** Play a sound that is not a game cue (the clock tick). */
  run(r: Recipe | undefined) {
    if (!r || !this.enabled || !this.ac || !this.chain || !this.noiseBufs || this.ac.state !== 'running') return
    const bus = this.ac.createGain()
    bus.connect(this.chain.input)
    this.buses.add(bus)
    const jitter = 0.96 + Math.random() * 0.08 // never exactly the same twice
    r({ ac: this.ac, out: bus, t0: this.ac.currentTime + 0.01, p: this.pitch * jitter, rnd: Math.random, ...this.noiseBufs })
    setTimeout(() => { bus.disconnect(); this.buses.delete(bus) }, 3500)
  }

  /** Skip pressed: fade everything out quickly instead of letting a long tail play over the next move. */
  stop() {
    if (!this.ac) return
    const t = this.ac.currentTime
    for (const b of this.buses) { b.gain.cancelScheduledValues(t); b.gain.setTargetAtTime(0, t, 0.03) }
  }
}
