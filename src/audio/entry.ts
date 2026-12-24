// The armies arriving: the sound of the knight shattering in the opening titles (rock splitting, a
// boom under it, rubble skittering), cut short and heaped into the middle of the pieces' landing.
// The layers are a copy of intro/sound.ts, so that the titles stay exactly as they are.
import type { Ctx, Recipe } from './engine'

let rock: AudioBuffer | undefined
function stoneNoise(ac: BaseAudioContext) {
  if (rock) return rock
  rock = ac.createBuffer(1, ac.sampleRate, ac.sampleRate)
  const data = rock.getChannelData(0)
  let n = 12345
  for (let i = 0; i < data.length; i++) { n = (n * 16807) % 2147483647; data[i] = n / 1073741823 - 1 }
  return rock
}

export function grit(c: Ctx, at: number, long: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'bandpass') {
  const t = c.t0 + at
  const src = c.ac.createBufferSource(), f = c.ac.createBiquadFilter(), g = c.ac.createGain()
  src.buffer = stoneNoise(c.ac); f.type = type; f.frequency.value = freq; f.Q.value = q
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + long)
  src.connect(f); f.connect(g); g.connect(c.out); src.start(t, c.rnd() * 0.5, long + 0.02)
}

export function boom(c: Ctx, at: number, long: number, from: number, to: number, gain: number) {
  const t = c.t0 + at
  const o = c.ac.createOscillator(), g = c.ac.createGain()
  o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + long)
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + long)
  o.connect(g); g.connect(c.out); o.start(t); o.stop(t + long + 0.05)
}

/** A shade below the titles' pitch: heavier. */
const LOW = 0.8

export const marching = (lands: { ms: number }[], kings: number): Recipe => (c) => {
  // The middle of the arrival, which is where the noise belongs.
  const middle = lands.reduce((n, l) => n + l.ms, 0) / lands.length / 1000
  const split = middle - 0.08
  for (const [dt, freq, gain] of [[0, 1900, 1.1], [0.03, 850, 1], [0.075, 1300, 0.8], [0.13, 520, 0.9]] as const) grit(c, split + dt, 0.09, freq * LOW, 2.2, gain)
  grit(c, split, 0.35, 240 * LOW, 0.8, 0.9, 'lowpass')
  boom(c, split, 0.35, 92, 34, 0.6)
  for (let i = 0; i < 28; i++) {
    // Thickest in the middle, thinning both ways, never evenly spaced.
    const at = middle + (c.rnd() - c.rnd()) * 0.28 + c.rnd() ** 3 * 0.1
    grit(c, Math.max(0, at), 0.02 + c.rnd() * 0.035, (500 + c.rnd() * 2300) * LOW, 4, 0.2 + c.rnd() ** 2 * 0.65)
  }
  // The kings, last and heavy.
  grit(c, kings / 1000, 0.09, 700 * LOW, 3, 0.8)
  boom(c, kings / 1000, 0.2, 130, 70, 0.6)
}
