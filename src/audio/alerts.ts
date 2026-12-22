// Sounds that are about the game table rather than a piece: your turn, and a stone piece breaking.
import { noise, tone, type Recipe } from './engine'

/** A wooden knock and a rising two-note call: the opponent has moved. Meant to carry across a room. */
export const yourTurn: Recipe = (c) => {
  noise(c, { type: 'bandpass', f0: 1800, q: 5, dur: 0.035, gain: 0.7, a: 0.001 })
  tone(c, { f0: 420, f1: 260, dur: 0.07, gain: 0.5, a: 0.001 })
  tone(c, { type: 'triangle', f0: 660, f1: 660, at: 0.11, dur: 0.22, gain: 0.3 })
  tone(c, { type: 'triangle', f0: 990, f1: 990, at: 0.26, dur: 0.34, gain: 0.28 })
}

/** A carved piece cracking, then its rubble landing. */
export const crumble: Recipe = (c) => {
  for (const [at, g] of [[0, 1], [0.09, 0.6], [0.17, 0.8]] as const) {
    noise(c, { type: 'highpass', f0: 1400 + c.rnd() * 900, at, dur: 0.035, gain: 0.8 * g, a: 0.001 })
    tone(c, { type: 'square', f0: 380 + c.rnd() * 200, f1: 110, at, dur: 0.045, gain: 0.25 * g, a: 0.001 })
  }
  noise(c, { kind: 'brown', type: 'lowpass', f0: 800, f1: 160, at: 0.3, dur: 0.7, gain: 0.9, a: 0.04 })
  for (let i = 0; i < 14; i++) noise(c, { type: 'bandpass', f0: 700 + c.rnd() * 2200, q: 8, at: 0.35 + c.rnd() * 0.75, dur: 0.04, gain: 0.3 })
}
