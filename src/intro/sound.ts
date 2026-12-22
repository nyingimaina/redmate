// The opening's soundtrack, rendered once from the same timings the pictures use, so a knock is the
// frame the piece lands. Browsers hold audio until a tap: until then the caller offers one, and the
// track is joined at whatever moment the pictures have reached.
import { buildChain, makeCtx, type Ctx } from '../audio/engine'
import { bodyFall, clang, impactSound, swoosh } from '../audio/impacts'

export interface Beats { length: number; lands: number[]; hit: number; sway: number; walk: number; fall: number; title: number }

async function render(b: Beats): Promise<AudioBuffer> {
  const sr = 32000
  const ac = new OfflineAudioContext(1, Math.ceil(sr * (b.length + 1)), sr)
  const out = buildChain(ac).input
  const hit = (fn: (c: Ctx) => void, at: number, pitch = 1, seed = 7) => fn(makeCtx(ac, out, { t0: at, p: pitch, seed }))
  const tone = (from: number, to: number, f0: number, f1: number, gain: number, type: OscillatorType = 'sine', attack = 0.01) => {
    const o = ac.createOscillator(), g = ac.createGain()
    o.type = type
    o.frequency.setValueAtTime(f0, from); o.frequency.exponentialRampToValueAtTime(f1, to)
    g.gain.setValueAtTime(0.0001, from); g.gain.linearRampToValueAtTime(gain, from + attack); g.gain.exponentialRampToValueAtTime(0.0001, to)
    o.connect(g); g.connect(out); o.start(from); o.stop(to + 0.05)
  }
  // The dark under the studio's card, and a floor of it under the game.
  for (const f of [55, 82.4, 110.3]) tone(0.1, b.fall, f, f * 1.004, 0.09, 'triangle', 1.6)
  tone(0.3, 2.9, 440, 437, 0.05, 'sine', 0.8)
  // Stone: everything here is broken noise, not notes.
  const noise = ac.createBuffer(1, sr, sr), data = noise.getChannelData(0)
  let n = 12345
  for (let i = 0; i < data.length; i++) { n = (n * 16807) % 2147483647; data[i] = n / 1073741823 - 1 }
  const grit = (at: number, long: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'bandpass') => {
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain()
    src.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = q
    g.gain.setValueAtTime(gain, at); g.gain.exponentialRampToValueAtTime(0.0001, at + long)
    src.connect(f); f.connect(g); g.connect(out); src.start(at, (at * 7.31) % 0.5, long + 0.02)
  }
  /** A stone piece set down hard on marble: a flat clack, a short ring off the slab, weight under it. */
  const set = (at: number) => {
    grit(at, 0.035, 2600, 1.2, 1.1)
    grit(at, 0.09, 700, 3, 0.7)
    grit(at + 0.05, 0.1, 190, 1, 0.35, 'lowpass') // the scrape as it settles
    tone(at, at + 0.12, 2150, 2100, 0.07); tone(at, at + 0.08, 3420, 3380, 0.045)
    tone(at, at + 0.14, 130, 70, 0.55)
  }
  b.lands.forEach(set)
  // The capture: rock splitting, a boom under it, then rubble skittering to rest.
  for (const [dt, freq, gain] of [[0, 1900, 1.3], [0.03, 850, 1.2], [0.075, 1300, 0.9], [0.13, 520, 1]] as const) grit(b.hit + dt, 0.09, freq, 2.2, gain)
  grit(b.hit, 0.55, 240, 0.8, 1.1, 'lowpass')
  tone(b.hit, b.hit + 0.5, 92, 34, 0.7)
  for (let i = 0; i < 34; i++) {
    const at = b.hit + 0.1 + (i / 34) ** 1.5 * 1.25 + ((i * 37) % 11) * 0.006
    grit(at, 0.02 + ((i * 13) % 5) * 0.008, 650 + ((i * 617) % 2600), 4, 0.75 * (1 - i / 40))
  }
  // A heart labouring while the beaten king sways.
  for (let at = b.sway; at < b.fall - 0.4; at += 0.72) { tone(at, at + 0.3, 90, 42, 0.55); tone(at + 0.18, at + 0.46, 80, 40, 0.35) }
  for (let i = 0; i < 3; i++) hit((c) => bodyFall(c, false), b.walk + 0.4 + i * 0.43, 1.9, 11 + i) // his steps
  hit(clang, b.fall - 0.55, 1.1)
  hit(swoosh, b.fall - 0.2, 0.85)
  hit((c) => impactSound(c, 'blade', true), b.fall, 0.9, 3)
  hit((c) => bodyFall(c, true), b.fall + 0.68, 0.75, 5)
  for (const [n, f] of [146.8, 220, 293.7, 440].entries()) tone(b.title + n * 0.12, b.length, f, f * 1.003, 0.085, 'triangle', 0.5)
  return ac.startRendering()
}

export function soundtrack(beats: Beats) {
  const ac = new AudioContext()
  const track = render(beats)
  let source: AudioBufferSourceNode | undefined, closed = false
  return {
    get blocked() { return ac.state !== 'running' },
    /** Start (or join) the track at `at()` seconds of the pictures. Call again from a tap to unblock. */
    async play(at: () => number) {
      try {
        const [buffer] = await Promise.all([track, ac.resume()])
        if (closed || source || ac.state !== 'running') return
        source = ac.createBufferSource()
        source.buffer = buffer
        const gain = ac.createGain(); gain.gain.value = 0.8
        source.connect(gain); gain.connect(ac.destination)
        source.start(0, Math.max(0, at()))
      } catch { /* silent titles are better than none */ }
    },
    stop() { if (!closed) { closed = true; void ac.close() } },
  }
}
