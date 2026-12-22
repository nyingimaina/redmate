// The director: turns "the mating blow" into a timeline. Pure data and maths, no renderer, so it is
// testable and the same scene could be staged by any 3D (or 2D) engine.
//
// Two clocks matter. `t` is real playback time. `world` is time inside the scene: it slows for
// slow motion and STOPS during the freeze, while the camera keeps moving on `t`. Everything that
// lives in the scene (poses, particles, projectiles) must be driven by `world`, never by `t`.

export type Vec3 = [number, number, number]
export interface CamKey { t: number; pos: Vec3; look: Vec3 }
export interface Frame {
  world: number // ms of scene time
  approach: number // 0..1 attacker closing in
  attack: number // attack clip progress
  death: number // death clip progress
  impact: number // ms of world time since the blow landed (negative before it)
  frozen: boolean
  cam: { pos: Vec3; look: Vec3 }
  title: boolean
}

export const BEATS = {
  approach: [0, 1600],
  windup: [1600, 2800], // slow motion
  snap: [2800, 3060], // whip into the strike
  freeze: [3060, 4860], // world stops, camera orbits
  follow: [4860, 5400],
  fall: [5400, 7600], // slow motion
  end: [7600, 8600],
} as const
export const DURATION = BEATS.end[1]
export const FREEZE_MS = BEATS.freeze[1] - BEATS.freeze[0]

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const lerp = (a: number, b: number, u: number) => a + (b - a) * u
const smooth = (u: number) => u * u * (3 - 2 * u)
const span = (t: number, [a, b]: readonly [number, number]) => clamp01((t - a) / (b - a))

/** Scene-time playback rate per beat. */
const RATES: [readonly [number, number], number][] = [
  [BEATS.approach, 1], [BEATS.windup, 0.35], [BEATS.snap, 1.6], [BEATS.freeze, 0], [BEATS.follow, 1.3], [BEATS.fall, 0.35], [BEATS.end, 0.35],
]
export function worldAt(t: number) {
  let w = 0
  for (const [[a, b], rate] of RATES) w += Math.max(0, Math.min(t, b) - a) * rate
  return w
}

export interface Blocking {
  /** Clip progress at which this attack connects (the pose that gets frozen). */
  impactAt: number
  ranged: boolean
}

/** Camera path. The freeze is an orbit around the point of impact. */
function camera(t: number): { pos: Vec3; look: Vec3 } {
  const [f0, f1] = BEATS.freeze
  const orbit = (u: number): Vec3 => {
    const a = lerp(-0.65, 1.2, smooth(u)) // radians around the vertical axis; 0 = straight side view. Stays in front of the blow.
    const r = 3.3 - 0.5 * Math.sin(Math.PI * u)
    return [0.1 + Math.sin(a) * r, 0.9 + 0.85 * Math.sin(Math.PI * u), Math.cos(a) * r]
  }
  if (t >= f0 && t < f1) return { pos: orbit((t - f0) / (f1 - f0)), look: [0.1, 1.05, 0] }
  const keys: CamKey[] = [
    { t: 0, pos: [-3.6, 0.45, 3.4], look: [-1.2, 1.1, 0] }, // low, looking up at the attacker
    { t: 1600, pos: [-1.6, 0.6, 3.9], look: [-0.5, 1.1, 0] },
    { t: 2800, pos: [-0.9, 0.75, 3.6], look: [-0.1, 1.1, 0] },
    { t: f0, pos: orbit(0), look: [0.1, 1.05, 0] },
    { t: f1, pos: orbit(1), look: [0.1, 1.05, 0] },
    { t: 5400, pos: [0.4, 0.8, 4.2], look: [0.3, 0.9, 0] },
    { t: DURATION, pos: [0.2, 3.1, 5.6], look: [0.3, 0.4, 0] }, // crane up over the fallen
  ]
  // The orbit ends behind the set; cut (not swing) back to the front for the fall.
  if (t >= f1 && t < 5400) { const u = smooth((t - f1) / (5400 - f1)); return { pos: [lerp(1.2, 0.4, u), lerp(0.5, 0.8, u), lerp(3.4, 4.2, u)], look: [0.3, lerp(1.1, 0.9, u), 0] } }
  let i = 1
  while (i < keys.length - 1 && t > keys[i]!.t) i++
  const a = keys[i - 1]!, b = keys[i]!
  const u = smooth(clamp01((t - a.t) / (b.t - a.t || 1)))
  const mix = (p: Vec3, q: Vec3): Vec3 => [lerp(p[0], q[0], u), lerp(p[1], q[1], u), lerp(p[2], q[2], u)]
  return { pos: mix(a.pos, b.pos), look: mix(a.look, b.look) }
}

export function frameAt(t: number, b: Blocking): Frame {
  const time = Math.max(0, Math.min(DURATION, t))
  const world = worldAt(time)
  const attack = time < BEATS.windup[0] ? 0
    : time < BEATS.snap[0] ? lerp(0, b.impactAt * 0.66, smooth(span(time, BEATS.windup)))
    : time < BEATS.follow[0] ? lerp(b.impactAt * 0.66, b.impactAt, span(time, BEATS.snap))
    : lerp(b.impactAt, 1, span(time, [BEATS.follow[0], BEATS.fall[0] + 700]))
  const death = time < BEATS.follow[0] ? 0.1 * span(time, BEATS.snap)
    : time < BEATS.fall[0] ? lerp(0.1, 0.5, span(time, BEATS.follow))
    : lerp(0.5, 1, span(time, BEATS.fall))
  return {
    world,
    approach: smooth(span(time, BEATS.approach)),
    attack,
    death,
    impact: world - worldAt(BEATS.freeze[0]),
    frozen: time >= BEATS.freeze[0] && time < BEATS.freeze[1],
    cam: camera(time),
    title: time >= BEATS.end[0] - 600,
  }
}

// ---- Shots: the replay of recent moves, and the endings that have no blow. ----

export type ShotKind = 'finish' | 'strike' | 'check' | 'promote' | 'advance' | 'yield' | 'standoff'

export const SHOT_MS: Record<ShotKind, number> = { finish: DURATION, strike: 2800, check: 2000, promote: 2000, advance: 1400, yield: 7000, standoff: 7000 }

/** Camera set-ups the replay cycles through, so six shots do not look like one. [from, to, look] */
const ANGLES: [Vec3, Vec3, Vec3][] = [
  [[-2.3, 0.7, 3.5], [-1.0, 0.9, 3.3], [-0.2, 1.1, 0]], // low, from the attacker's side
  [[1.9, 1.5, 3.4], [1.1, 1.2, 3.1], [-0.1, 1.05, 0]], // from behind the victim
  [[0.2, 3.0, 4.2], [-0.4, 2.3, 3.8], [-0.2, 0.8, 0]], // high
  [[-0.2, 0.3, 3.7], [0.5, 0.45, 3.3], [0, 1.15, 0]], // worm's eye
]

const ramp = (t: number, a: number, b: number) => clamp01((t - a) / (b - a))
const along = (p: Vec3, q: Vec3, u: number): Vec3 => [lerp(p[0], q[0], u), lerp(p[1], q[1], u), lerp(p[2], q[2], u)]

/** The frame for any shot. 'finish' is the full mating blow above; the rest are built here. */
export function shotFrame(kind: ShotKind, time: number, b: Blocking, angle = 0): Frame {
  if (kind === 'finish') return frameAt(time, b)
  const t = Math.max(0, Math.min(SHOT_MS[kind], time))
  const [from, to, look] = ANGLES[angle % ANGLES.length]!
  const cam = { pos: along(from, to, smooth(t / SHOT_MS[kind])), look }
  const quiet = { death: 0, impact: -1, frozen: false, title: false }
  if (kind === 'strike') {
    const hold = [1500, 1850] as const // a held breath at contact, shorter than the finale's freeze
    const world = Math.min(t, hold[0]) + Math.max(0, t - hold[1])
    const attack = t < 650 ? 0 : t < hold[0] ? lerp(0, b.impactAt, ramp(t, 650, hold[0])) : lerp(b.impactAt, 1, ramp(t, hold[1], 2700))
    return {
      world, cam, attack, title: false,
      approach: lerp(0.4, 1, smooth(ramp(t, 0, 650))),
      death: lerp(0, 0.95, ramp(t, hold[1], SHOT_MS.strike - 100)),
      impact: world - hold[0],
      frozen: t >= hold[0] && t < hold[1],
    }
  }
  if (kind === 'check') // the weapon comes up and stops short of the king
    return { ...quiet, world: t, cam, approach: lerp(0.3, 1, smooth(ramp(t, 0, 800))), attack: t < 800 ? 0 : lerp(0, b.impactAt * 0.7, smooth(ramp(t, 800, 1600))) }
  if (kind === 'advance' || kind === 'promote') return { ...quiet, world: t, cam, approach: smooth(ramp(t, 0, SHOT_MS[kind] - 200)), attack: 0, title: kind === 'promote' && t > 900 }
  // Endings: the camera walks a slow circle round the two of them.
  const u = smooth(t / SHOT_MS[kind])
  const a = lerp(-0.9, 1.0, u), r = lerp(4.6, 3.4, u)
  return {
    ...quiet, world: t,
    cam: { pos: [Math.sin(a) * r, lerp(0.5, 1.7, u), Math.cos(a) * r], look: [0, 0.95, 0] },
    approach: smooth(ramp(t, 0, 2600)),
    attack: 0,
    death: kind === 'yield' ? ramp(t, 2200, 4200) : 0, // here: how far the loser has knelt
    title: t > 4200,
  }
}
