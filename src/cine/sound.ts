// The endings speak the game's own stone: the clack of a piece on marble, rock splitting with a boom
// under it, and rubble skittering to rest, as in the titles and the armies arriving.
import { buildChain, makeCtx, noise, type Ctx } from '../audio/engine'
import { boom, grit } from '../audio/entry'
import { cues, duration, type Cue, type Style } from './script'

/** A stone piece set down on marble: a flat clack and the weight under it. */
function set(c: Ctx, gain: number, at = 0, pitch = 1) {
  grit(c, at, 0.035, 2600 * pitch, 1.2, 1.1 * gain)
  grit(c, at, 0.09, 700 * pitch, 3, 0.7 * gain)
  boom(c, at, 0.14, 130 * pitch, 70 * pitch, 0.55 * gain)
}

/** Rock splitting. */
function split(c: Ctx, gain: number) {
  for (const [dt, freq, g] of [[0, 1900, 1.3], [0.03, 850, 1.2], [0.075, 1300, 0.9], [0.13, 520, 1]] as const) grit(c, dt, 0.09, freq * 0.85, 2.2, g * gain)
  grit(c, 0, 0.55, 220, 0.8, 1.1 * gain, 'lowpass')
  boom(c, 0, 0.5, 92, 34, 0.7 * gain)
}

/** Rubble, thick at first and thinning, never evenly spaced. */
function rubble(c: Ctx, count: number, long: number, gain: number) {
  for (let i = 0; i < count; i++) {
    const at = Math.max(0, (i / count) ** 1.5 * long + (c.rnd() - 0.5) * 0.09)
    grit(c, at, 0.02 + c.rnd() * 0.035, 650 + c.rnd() * 2600, 4, gain * (1 - i / (count * 1.2)) * (0.5 + c.rnd() * 0.5))
  }
}

const PLAY: Record<Cue['kind'], (c: Ctx) => void> = {
  lift: (c) => grit(c, 0, 0.3, 190, 1, 0.45, 'lowpass'), // stone dragged off its square
  whoosh: (c) => noise(c, { type: 'bandpass', f0: 250, f1: 1500, q: 1.6, dur: 0.46, gain: 0.22, a: 0.4 }),
  tap: (c) => set(c, 0.45, 0, 1.15),
  crack: (c) => { split(c, 1); rubble(c, 34, 1.25, 0.75) },
  shatter: (c) => { split(c, 1.15); split({ ...c, t0: c.t0 + 0.07 }, 0.6); rubble(c, 54, 1.6, 0.85) },
  thud: (c) => { set(c, 1, 0, 0.7); boom(c, 0, 0.35, 105, 42, 0.6) },
  clatter: (c) => rubble(c, 22, 0.9, 0.55),
}

/** The whole soundtrack, rendered ahead so nothing is synthesised while the film plays. */
export async function renderSound(style: Style, moved = false): Promise<AudioBuffer> {
  const sr = 32000
  const ac = new OfflineAudioContext(1, Math.ceil(sr * (duration(style) / 1000 + 0.8)), sr)
  const out = buildChain(ac).input
  cues(style, moved).forEach((cue, i) => PLAY[cue.kind](makeCtx(ac, out, { t0: cue.t / 1000, seed: 41 + i })))
  return ac.startRendering()
}
