// The duel: the two kings trade a random set of exchanges, then one dies. Pure data and maths (no
// renderer). White is always on the left and Black on the right, so you know who is who.
//
// Two clocks. `t` is real playback time. `world` is time inside the scene: it slows for slow motion
// and STOPS during the freeze, while the camera keeps moving on `t`. Everything in the scene is a
// function of `world`; only the camera uses `t`.
import type { Color } from '../core/types'

import { finisher, type FinisherDef, type FinisherId } from './finishers'
export { FINISHERS, finisher } from './finishers'
export type Finisher = FinisherId

/** 'duel' = fight then kill; 'execution' = the loser gave up; 'draw' = fight, and nobody dies. */
export type Mode = 'duel' | 'execution' | 'draw'
export interface DuelPlan { mode: Mode; winner: Color; finisher: Finisher; dominance: number; seed: number }

export type Strike = 'slashA' | 'slashB' | 'slashC' | 'heavy' | 'thrust' | 'shove'
export type Act = Strike | 'guard' | 'walk' | 'block' | 'hurt' | 'hurtHead' | 'knock' | 'roll' | 'die' | 'kneel'

export interface Pose {
  act: Act
  /** Seconds for the looping acts (guard, walk); 0..1 otherwise. For a strike: the wind-up, 1 = contact. */
  p: number
  /** Strikes only: follow-through after contact, 0..1. */
  after?: number
  /** How much of `act` over the guard stance, 0..1. */
  mix: number
  /** Point the weapon this way (forward, up) instead of letting the hand decide: thrusts. */
  aim?: [number, number]
}
export interface Actor {
  /** Neutral position along the line of the fight. */
  x: number
  /** 0..1: how far a striker has closed to where its weapon reaches the other. */
  lunge: number
  lift: number
  lean: number
  pose: Pose
}

export type ExchangeKind = 'clash' | 'hit' | 'dodge' | 'counter' | 'lock' | 'shove'
export interface Exchange { kind: ExchangeKind; by: Color; strike: Strike; reply: Strike; from: number; length: number; centre: number; next: number }

export type CueKind = 'step' | 'swing' | 'clang' | 'hit' | 'thud' | 'fall' | 'riser' | 'victory' | 'sever' | 'crush' | 'stab' | 'blast' | 'gun' | 'bow' | 'saw' | 'fire' | 'beam' | 'ice' | 'zap' | 'void' | 'chain' | 'hum'
/** Something that happens at a moment of scene time: a sound, and perhaps sparks or blood on `on`. */
export interface Cue { world: number; t: number; kind: CueKind; by?: Color; on?: Color }

export interface Duel {
  plan: DuelPlan
  exchanges: Exchange[]
  /** Scene times: walk-in ends, the guard break starts, the finisher starts. */
  intro: number; breakAt: number; finishAt: number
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

const INTRO = 1400, BREAK = 1700, FINISH = 3800, OUTRO = 1200
const CONTACT = 850 // within an exchange
const KILL = 1400 // within the finisher
export const FREEZE_MS = 1000
/** Real time the trading of blows takes, however many scene seconds it holds: a full duel runs about 15 s. */
const FIGHT_REAL = 7300
const LENGTH: Record<ExchangeKind, number> = { clash: 1500, hit: 1600, dodge: 1500, counter: 2100, lock: 2100, shove: 1500 }
const STRIKES: Strike[] = ['slashA', 'slashB', 'slashC', 'heavy']
const ARENA = 1.4

function mulberry(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let x = Math.imul(s ^ (s >>> 15), 1 | s)
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

/** Does the loser die on their knees? Otherwise on their feet. */
export const kneels = (plan: DuelPlan) => plan.mode === 'draw' || plan.mode === 'execution' || !!finisher(plan.finisher).kneel

/** Does the winner stand off for this one? */
export const ranged = (def: FinisherDef) => def.move === 'shoot' || def.move === 'throw' || def.move === 'cast'
/** Scene ms before (or after) the killing moment at which the weapon is set going, and at which it arrives. */
const lead = (def: FinisherDef) => (def.shot === 'weapon' ? 420 : def.shot === 'chain' ? 300 : def.shot === 'bullet' || def.shot === 'pellets' || def.shot === 'bolt' || def.shot === 'arrows' || def.shot === 'rocket' ? 220 : def.shot || def.move === 'cast' || def.voice === 'saw' ? 600 : 0)
export const fireAt = (d: Pick<Duel, 'plan' | 'killAt'>) => d.killAt - lead(finisher(d.plan.finisher))
export const landsAt = (d: Pick<Duel, 'plan' | 'killAt'>) => d.killAt + (finisher(d.plan.finisher).shot ? 40 : 0)

function choose(plan: DuelPlan, rnd: () => number): { kind: ExchangeKind; by: Color }[] {
  if (plan.mode === 'execution') return []
  const pick = <T>(list: T[]) => list[Math.floor(rnd() * list.length)]!
  const winner = plan.winner, loser = other(winner)
  // A runaway game gives a one-sided duel; a close one trades evenly.
  const share = plan.mode === 'draw' ? 0.5 : 0.5 + 0.4 * clamp01(plan.dominance)
  const side = () => (rnd() < share ? winner : loser)
  const count = 6
  const list: { kind: ExchangeKind; by: Color }[] = [{ kind: 'clash', by: side() }]
  const bag: ExchangeKind[] = ['clash', 'hit', 'dodge', 'counter', 'lock', 'shove']
  while (list.length < count) {
    const kind = pick(bag.filter((k) => k !== list[list.length - 1]!.kind))
    list.push({ kind, by: side() })
  }
  // The loser always lands one good blow, so it reads as a fight.
  list[1 + Math.floor(rnd() * (count - 1))] = { kind: 'hit', by: loser }
  return list
}

export function buildDuel(plan: DuelPlan): Duel {
  const rnd = mulberry(plan.seed)
  let at = INTRO, centre = 0
  const exchanges: Exchange[] = choose(plan, rnd).map(({ kind, by }) => {
    const strike = STRIKES[Math.floor(rnd() * STRIKES.length)]!, reply = STRIKES[Math.floor(rnd() * STRIKES.length)]!
    // Whoever comes off worse gives ground; near the edge of the arena the fight drifts back.
    const loses: Color | null = kind === 'lock' ? null : kind === 'counter' ? by : other(by)
    let next = centre + (loses ? sign(loses) * (0.3 + rnd() * 0.45) : 0)
    if (Math.abs(next) > ARENA) next = centre * 0.4
    const e = { kind, by, strike: kind === 'shove' ? ('shove' as Strike) : strike, reply, from: at, length: LENGTH[kind], centre, next }
    at += e.length
    centre = next
    return e
  })
  const breakAt = at
  const finishAt = breakAt + BREAK
  const killAt = finishAt + KILL
  const worldEnd = plan.mode === 'draw' ? finishAt + 1200 : finishAt + FINISH + OUTRO
  const duel: Duel = { plan, exchanges, intro: INTRO, breakAt, finishAt, killAt, worldEnd, duration: 0, cues: [], health: { w: [], b: [] } }
  duel.duration = realAt(duel, worldEnd)

  const cue = (world: number, kind: CueKind, by?: Color, on?: Color) => duel.cues.push({ world, t: realAt(duel, world), kind, by, on })
  for (let w = 100; w < INTRO - 500; w += 520) cue(w, 'step')
  for (const e of exchanges) {
    const def = other(e.by), t = e.from
    cue(t + 420, 'swing', e.by)
    if (e.kind === 'hit') { cue(t + CONTACT, 'hit', e.by, def); cue(t + CONTACT + 260, 'thud') }
    else if (e.kind === 'dodge') cue(t + CONTACT, 'step')
    else if (e.kind === 'shove') { cue(t + CONTACT, 'thud', e.by, def); cue(t + CONTACT + 380, 'step') }
    else cue(t + CONTACT, 'clang', e.by, def)
    if (e.kind === 'lock') { cue(t + 1150, 'clang', e.by); cue(t + 1500, 'clang', def); cue(t + 1620, 'thud') }
    if (e.kind === 'counter') { cue(t + 1150, 'swing', def); cue(t + 1500, 'hit', def, e.by) }
  }
  const winner = plan.winner, loser = other(winner)
  if (plan.mode === 'draw') cue(finishAt + 500, 'fall')
  else {
    if (plan.mode === 'duel') {
      cue(breakAt + 420, 'swing', winner)
      cue(breakAt + CONTACT, 'hit', winner, loser)
    }
    if (kneels(plan)) cue(breakAt + 1450, 'thud')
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

/** Every blow takes a bite. The sizes are scaled so the fight ends where the story needs it to. */
function healthOf(d: Duel): Duel['health'] {
  const { plan } = d
  const out: Duel['health'] = { w: [], b: [] }
  for (const c of ['w', 'b'] as const) {
    const wins = plan.mode !== 'draw' && c === plan.winner
    // What is left when the blows stop (the loser's last sliver goes with the finisher).
    const end = plan.mode === 'execution' ? 1 : plan.mode === 'draw' ? 0.2 : wins ? 0.3 + 0.4 * clamp01(plan.dominance) : 0.14
    const blows = d.cues.filter((q) => q.on === c && q.world < d.finishAt && (q.kind === 'hit' || q.kind === 'thud' || q.kind === 'clang'))
      .sort((a, b) => a.world - b.world).map((q) => ({ world: q.world, size: q.kind === 'hit' ? 1 : q.kind === 'thud' ? 0.6 : 0.2 }))
    if (!blows.length && end < 1) blows.push({ world: d.breakAt, size: 1 })
    const total = blows.reduce((n, b) => n + b.size, 0)
    let left = 1
    for (const b of blows) out[c].push({ world: b.world, left: (left -= ((1 - end) * b.size) / total) })
    if (plan.mode !== 'draw' && !wins) {
      if (plan.finisher === 'disarm') out[c].push({ world: d.finishAt + 650, left: left / 2 })
      out[c].push({ world: d.killAt, left: 0 })
    }
  }
  return out
}

export const healthAt = (d: Duel, c: Color, w: number) => d.health[c].reduce((left, h) => (h.world <= w ? h.left : left), 1)

/** [scene-time length, playback rate]; a rate of 0 is the freeze, whose first figure is real time. */
function segments(d: Pick<Duel, 'plan' | 'exchanges' | 'intro' | 'finishAt' | 'killAt' | 'worldEnd'>): [number, number][] {
  const fight = d.exchanges.length ? (d.finishAt - d.intro) / FIGHT_REAL : 1.2
  const open: [number, number][] = [[d.intro, 1.2], [d.finishAt - d.intro, fight]]
  if (d.plan.mode === 'draw') return [...open, [d.worldEnd - d.finishAt, 0.8]]
  return [...open, [KILL - 350, 1.2], [350, 1.6], [FREEZE_MS, 0], [500, 1], [d.worldEnd - d.killAt - 500, 0.8]]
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

/** Both kings at scene time `w`. */
export function actorsAt(d: Duel, w: number): Record<Color, Actor> {
  const { plan } = d
  const out = {} as Record<Color, Actor>
  if (w < d.intro) {
    const u = smooth(ramp(w, 0, d.intro - 500))
    for (const c of ['w', 'b'] as const) out[c] = actor(sign(c) * lerp(2.2, NEUTRAL, u), u < 1 ? { act: 'walk', p: w / 1000 + (c === 'b' ? 0.5 : 0), mix: 1 } : guard(w, c === 'b' ? 600 : 0))
    return out
  }
  const e = d.exchanges.find((x) => w >= x.from && w < x.from + x.length)
  if (e) {
    const u = w - e.from, def = other(e.by)
    const slide = smooth(ramp(u, CONTACT, e.length))
    const centre = lerp(e.centre, e.next, slide)
    const a = actor(centre + sign(e.by) * NEUTRAL, guard(w)), b = actor(centre + sign(def) * NEUTRAL, guard(w, 600))
    if (e.kind === 'lock') { // both swing, the weapons bind, they heave apart
      for (const [who, s] of [[a, e.strike], [b, e.reply]] as const) {
        who.pose = strike(s, u, 250, CONTACT, 2050)
        who.pose.after = 0.25 * ramp(u, 1550, 1900)
        who.lunge = 0.55 * closeIn(u, 250, CONTACT, 1550, 1950)
      }
    } else {
      a.pose = strike(e.strike, u, 250, CONTACT, 1400)
      a.lunge = closeIn(u, 200, CONTACT, 1000, e.kind === 'counter' ? 1500 : e.length - 50)
      if (e.kind === 'hit') b.pose = react('hurt', u, CONTACT, CONTACT + 650)
      else if (e.kind === 'shove') b.pose = react('knock', u, CONTACT, e.length)
      else if (e.kind === 'dodge') {
        b.pose = react('roll', u, 420, 1400)
        b.x += sign(def) * 0.75 * smooth(ramp(u, 430, CONTACT)) * (1 - smooth(ramp(u, 1050, e.length)))
      } else b.pose = { act: 'block', p: 0.45 * smooth(ramp(u, 450, CONTACT)), mix: ramp(u, 450, 650) * (1 - ramp(u, 1050, 1250)) }
      if (e.kind === 'counter' && u >= 1050) { // blocked, then straight back at them
        b.pose = strike(e.reply, u, 1050, 1500, 2050)
        b.lunge = closeIn(u, 1050, 1500, 1650, 2080)
        if (u >= 1500) { a.pose = react('hurt', u, 1500, 2100); a.lunge = 1 - smooth(ramp(u, 1500, 2050)) }
      }
    }
    out[e.by] = a
    out[def] = b
    return out
  }
  return finishing(d, w)
}

function finishing(d: Duel, w: number): Record<Color, Actor> {
  const { plan } = d
  const winner = plan.winner, loser = other(winner)
  const centre = d.exchanges.length ? d.exchanges[d.exchanges.length - 1]!.next : 0
  const a = actor(centre + sign(winner) * NEUTRAL, guard(w)), b = actor(centre + sign(loser) * NEUTRAL, guard(w, 600))
  const u = w - d.breakAt, k = w - d.finishAt
  if (plan.mode === 'draw') { // spent: both go down to one knee
    const down = smooth(ramp(u, 100, 1300))
    a.pose = { act: 'kneel', p: 0, mix: down }
    b.pose = { act: 'kneel', p: 0, mix: down }
  } else if (k < 0) { // the guard breaks
    if (plan.mode === 'duel') {
      a.pose = strike('heavy', u, 250, CONTACT, 1500)
      a.lunge = closeIn(u, 200, CONTACT, 1050, 1650)
    }
    const hit = plan.mode === 'duel' && u < CONTACT + 500 ? react('knock', u, CONTACT, CONTACT + 700) : null
    b.pose = hit ?? (kneels(plan) ? { act: 'kneel', p: 0, mix: smooth(ramp(u, 1050, 1600)) } : react('hurt', u, 1300, 2600, 0.5))
  } else {
    const def = finisher(plan.finisher)
    const dies = smooth(ramp(k, KILL + 700, KILL + 2300))
    const stance: Pose = kneels(plan) ? { act: 'kneel', p: 0, mix: 1 } : { act: 'hurt', p: 0.35, mix: 0.8 }
    b.pose = dies > 0 ? { act: 'die', p: dies, mix: ramp(k, KILL + 700, KILL + 1000) } : stance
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
      a.pose = raised ? { act: 'heavy', p: 0.55 * smooth(ramp(k, 0, 700)), mix: ramp(k, 0, 250), aim: [0.1, 1] }
        : { act: 'thrust', p: smooth(ramp(k, KILL - 250, KILL)), after: 0.3 * ramp(k, KILL + 900, KILL + 1500), mix: 1 - ramp(k, KILL + 1500, KILL + 1900), aim: [0.35, -1] }
      a.lunge = smooth(ramp(k, 0, KILL - 250)) * (1 - smooth(ramp(k, KILL + 900, KILL + 1600)))
    } else if (def.move === 'shoot' || def.move === 'cast') { // stand off, level it, and let it rip
      a.pose = { act: 'thrust', p: smooth(ramp(k, 150, 650)), after: 0.25 * ramp(k, KILL + 1000, KILL + 1600), mix: ramp(k, 100, 350) * (1 - ramp(k, KILL + 1500, KILL + 1900)), aim: def.move === 'cast' ? [0.8, 0.45] : [1, 0] }
      const fired = fireAt(d) - d.finishAt
      if (def.voice === 'gun') a.lean = 0.12 * ramp(k, fired, fired + 60) * (1 - ramp(k, fired + 60, fired + 400)) * (plan.winner === 'w' ? 1 : -1) // recoil
    } else if (def.move === 'throw') {
      const gone = fireAt(d) - d.finishAt
      a.pose = strike('slashA', k, 150, gone, gone + 600)
    } else {
      a.pose = strike(def.move === 'overhead' ? 'heavy' : 'slashB', k, 150, KILL, KILL + 900)
      a.lunge = closeIn(k, 100, KILL, KILL + 500, KILL + 1100)
    }
  }
  return { [winner]: a, [loser]: b } as Record<Color, Actor>
}

export type Vec3 = [number, number, number]
export interface Shot { pos: Vec3; look: Vec3; frozen: boolean; title: boolean }

const ANGLES = [ // swing round the fight (radians, 0 = side on), height, distance
  [0, 1.15, 4.6], [-0.45, 0.6, 4.1], [0.5, 1.7, 4.4], [-0.2, 2.5, 4.3], [0.3, 0.45, 3.9],
]

/** The camera at real time `t`. */
export function cameraAt(d: Duel, t: number): Shot {
  const w = worldAt(d, t)
  const a = actorsAt(d, w)
  const mid = (a.w.x + a.b.x) / 2
  const draw = d.plan.mode === 'draw'
  const title = draw ? w > d.finishAt : w >= d.finishAt + FINISH - 300
  // An impaled king is held off the ground: tilt up to keep the head in frame.
  const raise = d.plan.mode !== 'draw' && finisher(d.plan.finisher).move === 'impale' ? 0.25 * ramp(w, d.killAt, d.killAt + 600) * (1 - ramp(w, d.killAt + 1300, d.killAt + 1900)) : 0
  const at = (angle: number, height: number, r: number, cx: number, lookY = 1, frozen = false): Shot =>
    ({ pos: [cx + Math.sin(angle) * r, height + raise, Math.cos(angle) * (r + raise * 2)], look: [cx, lookY + raise, 0], frozen, title })
  if (w < d.intro) { const u = smooth(ramp(w, 0, d.intro)); return at(lerp(-0.7, 0, u), lerp(0.4, 1.15, u), lerp(5.6, 4.6, u), 0) }
  const i = d.exchanges.findIndex((x) => w >= x.from && w < x.from + x.length)
  if (i >= 0) { // a new set-up for each exchange, creeping in
    const e = d.exchanges[i]!, [angle, height, r] = ANGLES[i % ANGLES.length]!
    return at(angle! * (e.by === 'w' ? 1 : -1), height!, r! - 0.5 * ((w - e.from) / e.length), mid)
  }
  if (draw) { const u = smooth(ramp(w, d.breakAt, d.worldEnd)); return at(lerp(0, 0.6, u), lerp(1.2, 2.4, u), lerp(4.2, 5, u), mid, 0.7) }
  const loser = other(d.plan.winner), victim = a[loser].x
  const near = sign(loser) * 0.5 // favour the loser's side
  if (w < d.finishAt) return at(near * 0.5, 0.9, 4, mid)
  const far = ranged(finisher(d.plan.finisher)) // keep both in frame when the shot crosses the gap
  const freezeFrom = realAt(d, d.killAt)
  if (t >= freezeFrom && t < freezeFrom + FREEZE_MS) {
    const u = smooth((t - freezeFrom) / FREEZE_MS)
    return at(lerp(near, -near * 2.2, u), 1.1 + 0.7 * Math.sin(Math.PI * u), 4 - 0.4 * Math.sin(Math.PI * u), lerp(mid, victim, far ? 0.3 : 0.6), 1.1, true)
  }
  const k = w - d.finishAt
  if (k < KILL + 1) { const u = smooth(ramp(k, 0, KILL)); return at(lerp(near * 0.5, near, u), lerp(0.9, 0.55, u), lerp(4, far ? 4.1 : 3.2, u), lerp(mid, victim, u * (far ? 0.15 : 0.6)), 0.95) }
  const u = smooth(ramp(w, d.killAt + 600, d.worldEnd))
  return at(lerp(near, -near, u), lerp(0.7, 2.7, u), lerp(3.4, 4.6, u), lerp(victim, mid, 0.4), lerp(1, 0.4, u))
}
