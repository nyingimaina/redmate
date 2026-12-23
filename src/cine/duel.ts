// The end scene: the beaten king sways, dazed; the winner draws a weapon and finishes them. Pure
// data and maths (no renderer). White is always on the left and Black on the right.
//
// Two clocks. `t` is real playback time. `world` is time inside the scene: it slows for slow motion
// and STOPS during the freeze, while the camera keeps moving on `t`. Everything in the scene is a
// function of `world` (and of `idle`, time spent waiting for a tap); only the camera uses `t`.
import type { Color } from '../core/types'
import type { RegalId } from './outfits'

import { finisher, type FinisherDef, type FinisherId } from './finishers'
export { FINISHERS, finisher } from './finishers'
export type Finisher = FinisherId

/** 'duel' = a finisher; 'execution' = the loser gave up and kneels for it; 'draw' = both collapse. */
export type Mode = 'duel' | 'execution' | 'draw'
export interface DuelPlan {
  mode: Mode; winner: Color; finisher: Finisher; dominance: number; seed: number
  /** Share of each side's army still standing, 0..1: where the health bars start. */
  left?: Record<Color, number>
  /** The quick ending, for players who have seen it enough. */
  short?: boolean
  /** A ceremony for the winner in place of the dance. */
  regal?: RegalId
}

export type Strike = 'slashA' | 'slashB' | 'slashC' | 'heavy' | 'thrust' | 'shove'
export type Act = Strike | 'guard' | 'dazed' | 'hurt' | 'hurtHead' | 'die' | 'kneel' | 'walk' | 'block' | 'knock' | 'roll'

export interface Pose {
  act: Act
  /** Seconds for the looping acts (guard, dazed); 0..1 otherwise. For a strike: the wind-up, 1 = contact. */
  p: number
  /** Strikes only: follow-through after contact, 0..1. */
  after?: number
  /** How much of `act` over the base stance, 0..1. */
  mix: number
  /** Point the weapon this way (forward, up) instead of letting the hand decide: thrusts. */
  aim?: [number, number]
  /** Start from slack arms, not the sword guard. */
  limp?: boolean
}
export interface Actor {
  /** Neutral position along the line of the fight. */
  x: number
  /** 0..1: how far a striker has closed to where its weapon reaches the other. */
  lunge: number
  lift: number
  lean: number
  pose: Pose
  /**
   * Out on their feet: hips and trunk rolling along and across the line of the fight, knees giving,
   * and how firmly the feet stay planted while it happens (1 = rooted, 0 = the pose has the legs).
   */
  sway?: [number, number, number, number]
  /** 0..1: twisted back, winding up for the blow. */
  coil?: number
  /** Nothing in the hand: dazed, or not yet drawn. */
  empty?: boolean
}

export type CueKind = 'clang' | 'swing' | 'thud' | 'fall' | 'riser' | 'victory' | 'sever' | 'crush' | 'stab' | 'blast' | 'gun' | 'bow' | 'saw' | 'fire' | 'beam' | 'ice' | 'zap' | 'void' | 'chain' | 'hum'
/** Something that happens at a moment of scene time: a sound, and perhaps sparks or blood on `on`. */
export interface Cue { world: number; t: number; kind: CueKind; by?: Color; on?: Color }

export interface Duel {
  plan: DuelPlan
  /** Scene times: the weapon comes out, the finishing move starts. */
  drawAt: number; finishAt: number
  /** Scene time of the killing blow (the frozen moment). */
  killAt: number
  worldEnd: number
  duration: number
  cues: Cue[]
  /** Health bars: what each king has left from each moment of scene time on. */
  health: Record<Color, { world: number; left: number }[]>
}

export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')
export const sign = (c: Color) => (c === 'w' ? -1 : 1) // which side of the arena
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u
export const smooth = (u: number) => u * u * (3 - 2 * u)
export const ramp = (t: number, a: number, b: number) => clamp01((t - a) / (b - a))

/** Scene-time lengths: how long the loser sways, the weapon takes to come out, and the tail. */
const pace = (plan: DuelPlan) => (plan.short ? { daze: 1800, draw: 1100, outro: 1300 } : { daze: 4000, draw: 2400, outro: 1900 })
const FINISH = 3800
const KILL = 1400 // within the finisher
export const freezeOf = (plan: DuelPlan) => (plan.short ? 1000 : 1500)
/** The winner starts dancing this long after the start of the finishing move. */
export const DANCE = KILL + 1950
/** How long a regal finish lasts, from the moment the dance would have begun. */
export const CEREMONY = 8400
/** A dazed king has almost nothing left. */
const SLIVER = 0.08

/** Does the loser die on their knees? Only one who gave up, or a finisher that asks for it. */
export const kneels = (plan: DuelPlan) => plan.mode === 'execution' || !!finisher(plan.finisher).kneel

/** Does the winner stand off for this one? */
export const ranged = (def: FinisherDef) => def.move === 'shoot' || def.move === 'throw' || def.move === 'cast'
/** Scene ms before (or after) the killing moment at which the weapon is set going, and at which it arrives. */
const lead = (def: FinisherDef) => (def.shot === 'weapon' ? 420 : def.shot === 'chain' ? 300 : def.shot === 'bullet' || def.shot === 'pellets' || def.shot === 'bolt' || def.shot === 'arrows' || def.shot === 'rocket' ? 220 : def.shot || def.move === 'cast' || def.voice === 'saw' ? 600 : 0)
export const fireAt = (d: Pick<Duel, 'plan' | 'killAt'>) => d.killAt - lead(finisher(d.plan.finisher))
export const landsAt = (d: Pick<Duel, 'plan' | 'killAt'>) => d.killAt + (finisher(d.plan.finisher).shot ? 40 : 0)

export function buildDuel(plan: DuelPlan): Duel {
  const { daze: drawAt, draw, outro } = pace(plan)
  const finishAt = drawAt + draw, killAt = finishAt + KILL
  const worldEnd = plan.mode === 'draw' ? finishAt + 1900 : plan.regal ? finishAt + DANCE + CEREMONY : finishAt + FINISH + outro
  const duel: Duel = { plan, drawAt, finishAt, killAt, worldEnd, duration: 0, cues: [], health: { w: [], b: [] } }
  duel.duration = realAt(duel, worldEnd)

  const cue = (world: number, kind: CueKind, by?: Color, on?: Color) => duel.cues.push({ world, t: realAt(duel, world), kind, by, on })
  const winner = plan.winner, loser = other(winner)
  if (plan.mode === 'draw') cue(drawAt + 700, 'fall')
  else {
    cue(drawAt + 250, 'clang', winner) // the weapon catches the light
    cue(finishAt + 200, 'riser')
    const def = finisher(plan.finisher), fire = fireAt(duel), lands = landsAt(duel)
    if (def.move === 'disarm') cue(finishAt + 650, 'sever', winner, loser)
    if (def.voice === 'swing') cue(killAt - 250, 'swing', winner)
    else cue(fire, def.voice, winner)
    if (def.effect === 'slam') cue(lands + 520, 'crush', winner, loser)
    else if (def.blow !== def.voice) cue(lands, def.blow, winner, loser)
    if (def.effect === 'shatter') cue(lands + 700, 'crush', winner, loser)
    if (def.move === 'impale') cue(killAt + 1400, 'thud', winner, loser)
    if (!['burst', 'ash', 'shatter', 'void', 'sink', 'slam'].includes(def.effect)) cue(killAt + 1750, 'fall')
    cue(finishAt + FINISH, 'victory')
  }
  duel.cues.sort((a, b) => a.t - b.t)
  duel.health = healthOf(duel)
  return duel
}

/** The bars open on what is left of each army; the beaten side is down to a sliver. */
function healthOf(d: Duel): Duel['health'] {
  const { plan } = d
  const out: Duel['health'] = { w: [], b: [] }
  for (const c of ['w', 'b'] as const) {
    const army = plan.left?.[c] ?? 0.6
    const beaten = plan.mode !== 'draw' && c !== plan.winner
    const start = beaten ? SLIVER : Math.max(0.25, army)
    out[c].push({ world: 0, left: start })
    if (!beaten) continue
    if (plan.finisher === 'disarm') out[c].push({ world: d.finishAt + 650, left: start / 2 })
    out[c].push({ world: d.killAt, left: 0 })
  }
  return out
}

export const healthAt = (d: Duel, c: Color, w: number) => d.health[c].reduce((left, h) => (h.world <= w ? h.left : left), 1)

/** [scene-time length, playback rate]; a rate of 0 is the freeze, whose first figure is real time. */
function segments(d: Pick<Duel, 'plan' | 'finishAt' | 'killAt' | 'worldEnd'>): [number, number][] {
  if (d.plan.mode === 'draw') return [[d.worldEnd, 1]]
  const freeze = freezeOf(d.plan)
  if (d.plan.short) return [[d.finishAt, 1], [KILL - 350, 1.2], [350, 1.6], [freeze, 0], [500, 1], [d.worldEnd - d.killAt - 500, 0.9]]
  // Slow wind-up, sudden blow, frozen moment, slow collapse.
  return [[d.finishAt, 1], [KILL - 300, 0.75], [300, 1.6], [freeze, 0], [700, 0.5], [d.worldEnd - d.killAt - 700, 1]]
}

export function worldAt(d: Duel, t: number) {
  let w = 0, left = Math.max(0, t)
  for (const [len, rate] of segments(d)) {
    const real = rate === 0 ? len : len / rate
    if (left <= real) return w + left * rate
    left -= real
    w += rate === 0 ? 0 : len
  }
  return w
}
/** Real time at which scene time `w` is first reached. */
export function realAt(d: Duel, w: number) {
  let t = 0, left = w
  for (const [len, rate] of segments(d)) {
    if (rate === 0) { if (left > 0) t += len; continue }
    if (left <= len) return t + left / rate
    left -= len
    t += len / rate
  }
  return t
}


const guard = (w: number, offset = 0): Pose => ({ act: 'guard', p: (w + offset) / 1000, mix: 1 })
const actor = (x: number, pose: Pose): Actor => ({ x, lunge: 0, lift: 0, lean: 0, pose })
const strike = (act: Strike, u: number, from: number, hit: number, done: number): Pose =>
  ({ act, p: smooth(ramp(u, from, hit)), after: ramp(u, hit, done), mix: ramp(u, from, from + 160) * (1 - ramp(u, done - 180, done)) })
const react = (act: Act, u: number, from: number, to: number, reach = 1): Pose => ({ act, p: ramp(u, from, to) * reach, mix: ramp(u, from, from + 120) * (1 - ramp(u, to - 200, to)) })
const closeIn = (u: number, from: number, hit: number, hold: number, done: number) => smooth(ramp(u, from, hit)) * (1 - smooth(ramp(u, hold, done)))
const NEUTRAL = 0.9

/** Out on their feet: rocking in loose, uneven circles, the odd stumble. Never quite repeats. */
function daze(x: number, time: number, strength: number, down: number, phase: number): Actor {
  const t = time / 1000 + phase
  const along = (Math.sin(t * 2.3) * 0.3 + Math.sin(t * 3.7 + 1) * 0.11) * strength
  const across = (Math.cos(t * 1.9) * 0.26 + Math.sin(t * 4.3) * 0.07) * strength
  const a = actor(x, // the feet stay where they are
    down > 0 ? { act: 'kneel', p: 0, mix: down, limp: true } : { act: 'dazed', p: t, mix: 1, limp: true })
  // Knees soft, with a lurch every few seconds where they nearly go.
  const buckle = (1 - down) * (0.22 + 0.34 * Math.max(0, Math.sin(t * 1.55)) ** 3) * strength
  a.sway = [along, across, buckle, 1 - down] // no leaning the whole figure: the joints do the swaying
  a.empty = true
  return a
}

/**
 * The one stretch of each swing clip that is the blow: from the top of the wind-up (`from`), with
 * the contact somewhere in `hit`, resting at `end`. Outside it the clips swing a second time.
 */
export const SWING: Partial<Record<Strike, { from: number; hit: [number, number]; end: number }>> = {
  slashA: { from: 0.35, hit: [0.5, 0.6], end: 0.62 },
  slashB: { from: 0.3, hit: [0.42, 0.52], end: 0.6 },
  heavy: { from: 0.2, hit: [0.23, 0.32], end: 0.45 },
  thrust: { from: 0.12, hit: [0.2, 0.45], end: 0.6 },
}

/** Both kings at scene time `w`; `idle` is time spent waiting for the tap, during which the dazed still sway. */
export function actorsAt(d: Duel, w: number, idle = 0): Record<Color, Actor> {
  const { plan } = d
  const winner = plan.winner, loser = other(winner)
  if (plan.mode === 'draw') { // both finished: they sway, then go down together
    const out = {} as Record<Color, Actor>
    const fall = smooth(ramp(w, d.drawAt, d.drawAt + 1700))
    for (const c of ['w', 'b'] as const) {
      const a = daze(sign(c) * NEUTRAL, w + idle, 1 - fall, 0, c === 'w' ? 0 : 2.1)
      if (fall > 0) a.pose = { act: 'die', p: fall, mix: ramp(w, d.drawAt, d.drawAt + 300), limp: true }
      out[c] = a
    }
    return out
  }
  const k = w - d.finishAt
  const a = actor(sign(winner) * NEUTRAL, guard(w + idle))
  // One who gave up kneels throughout. Otherwise he stays on his feet to be seen swaying, and only
  // sinks (if the finisher wants him low) once the weapon is coming out.
  const down = plan.mode === 'execution' ? 1 : kneels(plan) ? smooth(ramp(w, d.drawAt, d.drawAt + 800)) : 0
  // The sway settles as the blow comes in, so there is something to aim at.
  const b = daze(sign(loser) * NEUTRAL, w + idle, 1 - 0.9 * smooth(ramp(k, 300, 900)), down, 0.7)
  if (w < d.finishAt) {
    const u = w - d.drawAt
    a.empty = u < 0
    // A gun comes up once and stays up: a flourish first and then taking aim reads as doing it twice.
    if (u >= 0 && finisher(plan.finisher).move === 'shoot') a.pose = { act: 'thrust', p: 1, mix: smooth(ramp(u, 0, 700)), aim: [1, 0] }
    // Anything else is simply in hand, at the ready: the only swing is the one that lands.
  } else {
    const def = finisher(plan.finisher)
    const dies = smooth(ramp(k, KILL + 700, KILL + 2300))
    const stance = b.pose
    b.pose = dies > 0 ? { act: 'die', p: dies, mix: ramp(k, KILL + 700, KILL + 1000), limp: !kneels(plan) } : stance
    if (b.sway) b.sway[3] *= 1 - dies // the fall takes the legs back
    // Wind right back before a hand-delivered blow, then unleash.
    if (!['shoot', 'cast', 'throw', 'disarm'].includes(def.move)) a.coil = smooth(ramp(k, 100, KILL - 450)) * (1 - ramp(k, KILL - 300, KILL - 60)) * (plan.short ? 0.6 : 1)
    const thrust = () => {
      const out = smooth(ramp(k, KILL + 1400, KILL + 1800))
      const rise = def.move === 'impale' ? smooth(ramp(k, KILL + 100, KILL + 900)) * (1 - smooth(ramp(k, KILL + 1300, KILL + 1600))) : 0
      a.pose = { ...strike('thrust', k, KILL - 400, KILL, KILL + 1900), after: 0.3 * ramp(k, KILL + 1400, KILL + 1900), aim: [1, rise * 0.75] }
      a.lunge = smooth(ramp(k, KILL - 400, KILL)) * (1 - out)
      b.lean = rise * 0.25
    }
    if (def.move === 'disarm' && k < 1000) {
      a.pose = strike('slashA', k, 100, 650, 1000)
      a.lunge = closeIn(k, 100, 650, 750, 1000)
      if (k >= 650) b.pose = react('hurt', k, 650, 1500, 0.6)
    } else if (def.move === 'impale' || def.move === 'disarm' || def.move === 'thrust') thrust()
    else if (def.move === 'execute') { // raise it high, hold, drive it down
      const raised = k < KILL - 250
      a.pose = raised ? { act: 'heavy', p: 0, mix: smooth(ramp(k, 0, 700)), aim: [0.1, 1] }
        : { act: 'thrust', p: smooth(ramp(k, KILL - 250, KILL)), after: 0.3 * ramp(k, KILL + 900, KILL + 1500), mix: 1 - ramp(k, KILL + 1500, KILL + 1900), aim: [0.35, -1] }
      a.lunge = smooth(ramp(k, 0, KILL - 250)) * (1 - smooth(ramp(k, KILL + 900, KILL + 1600)))
    } else if (def.move === 'shoot' || def.move === 'cast') { // stand off, level it, and let it rip
      const up = def.move === 'shoot' // already aiming: hold it there
      a.pose = { act: 'thrust', p: up ? 1 : smooth(ramp(k, 150, 650)), after: up ? 0 : 0.25 * ramp(k, KILL + 1000, KILL + 1600), mix: (up ? 1 : ramp(k, 100, 350)) * (1 - ramp(k, KILL + 1500, KILL + 1900)), aim: def.move === 'cast' ? [0.8, 0.45] : [1, 0] }
      const fired = fireAt(d) - d.finishAt
      if (def.voice === 'gun') a.lean = 0.12 * ramp(k, fired, fired + 60) * (1 - ramp(k, fired + 60, fired + 400)) * (plan.winner === 'w' ? 1 : -1) // recoil
    } else if (def.move === 'throw') {
      const gone = fireAt(d) - d.finishAt
      a.pose = strike('slashA', k, 150, gone, gone + 600)
    } else {
      // One movement: the weapon goes up, hangs there, and comes down fast.
      a.pose = {
        act: def.move === 'overhead' ? 'heavy' : 'slashB', p: ramp(k, KILL - 260, KILL) ** 2, after: ramp(k, KILL, KILL + 450),
        mix: smooth(ramp(k, 150, KILL - 420)) * (1 - ramp(k, KILL + 650, KILL + 950)),
      }
      a.lunge = closeIn(k, 100, KILL, KILL + 500, KILL + 1100)
    }
  }
  return { [winner]: a, [loser]: b } as Record<Color, Actor>
}

export type Vec3 = [number, number, number]
export interface Shot { pos: Vec3; look: Vec3; frozen: boolean; title: boolean }

/** The camera at real time `t`. */
export function cameraAt(d: Duel, t: number, idle = 0): Shot {
  const w = worldAt(d, t)
  const a = actorsAt(d, w, idle)
  const mid = (a.w.x + a.b.x) / 2
  const draw = d.plan.mode === 'draw'
  const title = draw ? w > d.drawAt + 1200 : w >= d.finishAt + FINISH - 300
  // An impaled king is held off the ground: tilt up to keep the head in frame.
  const raise = !draw && finisher(d.plan.finisher).move === 'impale' ? 0.25 * ramp(w, d.killAt, d.killAt + 600) * (1 - ramp(w, d.killAt + 1300, d.killAt + 1900)) : 0
  const at = (angle: number, height: number, r: number, cx: number, lookY = 1, frozen = false): Shot =>
    ({ pos: [cx + Math.sin(angle) * r, height + raise, Math.cos(angle) * (r + raise * 2)], look: [cx, lookY + raise, 0], frozen, title })
  if (draw) { const u = smooth(ramp(w, 0, d.worldEnd)); return at(lerp(-0.2, 0.5, u), lerp(1.1, 2.3, u), lerp(4.2, 5, u), mid, lerp(1, 0.6, u)) }
  const loser = other(d.plan.winner), victim = a[loser].x
  // Stay near side-on: further round and one king stands in front of the other.
  const near = sign(loser) * 0.3 // favour the loser's side
  const long = !d.plan.short
  // Long version: drift in on the dazed king until there is no mistaking the state he is in.
  if (w < d.drawAt) { const u = smooth(ramp(w, 0, d.drawAt)); return at(lerp(-near * 0.6, near * 0.3, u), 1.15, lerp(4.4, long ? 2.9 : 3.5, u), lerp(mid, victim, long ? lerp(0.2, 0.45, u) : 0.3), lerp(1.05, long ? 1.15 : 1.05, u)) }
  if (w < d.finishAt) { const u = smooth(ramp(w, d.drawAt, d.finishAt)); return at(-near * lerp(1.1, 0.7, u), lerp(long ? 0.55 : 0.8, long ? 0.9 : 1.1, u), long ? lerp(3.4, 3.7, u) : 3.5, lerp(mid, a[d.plan.winner].x, long ? 0.35 : 0.5), long ? 1.25 : 1.15) }
  const far = ranged(finisher(d.plan.finisher)) // keep both in frame when the shot crosses the gap
  const freezeFrom = realAt(d, d.killAt)
  if (t >= freezeFrom && t < freezeFrom + freezeOf(d.plan)) {
    const u = smooth((t - freezeFrom) / freezeOf(d.plan))
    return at(lerp(near, -near * 1.2, u), 1.1 + 0.5 * Math.sin(Math.PI * u), 4 - 0.4 * Math.sin(Math.PI * u), lerp(mid, victim, far ? 0.15 : 0.35), 1.1, true)
  }
  const k = w - d.finishAt
  if (k < KILL + 1) { const u = smooth(ramp(k, 0, KILL)); return at(lerp(near * 0.5, near, u), lerp(0.9, 0.55, u), lerp(4, far ? 4.1 : 3.2, u), lerp(mid, victim, u * (far ? 0.1 : 0.35)), 0.95) }
  const u = smooth(ramp(w, d.killAt + 600, d.worldEnd))
  const after = at(lerp(near, -near, u), lerp(0.7, 2.7, u), lerp(3.4, 4.6, u), lerp(victim, mid, 0.4), lerp(1, 0.4, u))
  // Then in on the winner for the dance, from the front: no mistaking whose it is.
  const v = smooth(ramp(k, DANCE - 250, DANCE + 450))
  if (v <= 0) return after
  const solo = at(-sign(d.plan.winner) * 0.6, 1.3, 3.1, a[d.plan.winner].x, 1.05)
  const mix = (p: Vec3, q: Vec3): Vec3 => [lerp(p[0], q[0], v), lerp(p[1], q[1], v), lerp(p[2], q[2], v)]
  return { ...after, pos: mix(after.pos, solo.pos), look: mix(after.look, solo.look) }
}
