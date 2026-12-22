// Sounds that are about the game table rather than a piece: your turn, and a stone piece breaking.
import { noise, tone, type Recipe } from './engine'

/**
 * The opponent has moved. Always the same wooden knock, so it is recognised; what follows darkens
 * with `threat` (0..1), using the tricks of horror scores. Calm: a bright rising fifth. Then the
 * interval sours, a low pair beats against itself, a heart starts, and at the worst two clashing
 * reeds rasp while something climbs. True infrasound is left out: no phone or laptop can play it.
 */
export const yourTurn = (threat = 0): Recipe => (c) => {
  noise(c, { type: 'bandpass', f0: 1800, q: 5, dur: 0.035, gain: 0.7, a: 0.001 })
  tone(c, { f0: 420, f1: 260, dur: 0.07, gain: 0.5, a: 0.001 })
  if (threat < 0.2) {
    tone(c, { type: 'triangle', f0: 660, f1: 660, at: 0.11, dur: 0.22, gain: 0.3 })
    tone(c, { type: 'triangle', f0: 990, f1: 990, at: 0.26, dur: 0.34, gain: 0.28 })
    return
  }
  // Unease: the second note falls instead of rising, to a tritone and then a bare semitone.
  const second = threat < 0.45 ? 466 : threat < 0.7 ? 622 : 440 * 1.0595
  const first = threat < 0.45 ? 622 : 440
  const long = 0.4 + threat * 0.9
  tone(c, { type: 'triangle', f0: first, f1: first * 0.985, at: 0.11, dur: 0.3 + threat * 0.4, gain: 0.26 })
  tone(c, { type: 'triangle', f0: second, f1: second * 0.97, at: 0.27, dur: long, gain: 0.26 })
  // Two low notes a few hertz apart throb; the octave above keeps it audible on small speakers.
  for (const [f, g] of [[55, 0.5], [58.5, 0.5], [110, 0.22], [117, 0.22]] as const) tone(c, { f0: f, f1: f * 0.94, at: 0.1, dur: long + 0.5, gain: g * threat, a: 0.25 })
  if (threat >= 0.45) for (const [at, g] of [[0.35, 1], [0.55, 0.7], [1.1, 1], [1.3, 0.7]] as const) { // heartbeat
    tone(c, { f0: 90, f1: 40, at, dur: 0.14, gain: 0.8 * g * threat, a: 0.004 })
    noise(c, { kind: 'brown', type: 'lowpass', f0: 300, at, dur: 0.1, gain: 0.5 * g * threat })
  }
  if (threat >= 0.7) {
    // Roughness, the quality of a scream: reeds some tens of hertz apart.
    for (const f of [740, 787, 1480, 1562]) tone(c, { type: 'sawtooth', f0: f, f1: f * 1.06, at: 0.3, dur: 1.3, gain: 0.07 * threat, a: 0.5, filter: { type: 'bandpass', f: 1800, q: 0.8 } })
    noise(c, { type: 'bandpass', f0: 300, f1: 4200, q: 4, at: 0.2, dur: 1.5, gain: 0.5 * threat, a: 1.3 }) // the rising air
  }
}

/**
 * Check. Nothing like the turn knock: a blade struck hard, then two brass-like stabs a semitone
 * apart and a falling boom. It should lift the head of someone who is not looking.
 */
export const checkAlarm: Recipe = (c) => {
  noise(c, { type: 'highpass', f0: 3200, dur: 0.05, gain: 0.9, a: 0.001 })
  for (const f of [2210, 2960, 4430]) tone(c, { type: 'square', f0: f, f1: f * 0.99, dur: 0.45, gain: 0.07, a: 0.001 }) // ringing steel
  for (const [at, long] of [[0.06, 0.16], [0.28, 0.6]] as const)
    for (const f of [311, 330, 622]) tone(c, { type: 'sawtooth', f0: f, f1: f * 0.98, at, dur: long, gain: 0.17, a: 0.01, filter: { type: 'lowpass', f: 2600, q: 0.8 } })
  tone(c, { f0: 140, f1: 34, at: 0.28, dur: 0.8, gain: 0.9, a: 0.004 })
}

/** Two war drums and a low swell: the board is about to open into the fight. */
export const kingsMeet: Recipe = (c) => {
  for (const [at, gain] of [[0, 1], [0.42, 0.75], [0.62, 0.9]] as const) tone(c, { f0: 110, f1: 38, at, dur: 0.45, gain })
  tone(c, { type: 'sawtooth', f0: 55, f1: 82, at: 0.1, dur: 1.6, gain: 0.12, a: 0.5 })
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
