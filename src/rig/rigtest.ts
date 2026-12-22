// Tests for the renderer-agnostic rig layer (no DOM, no Pixi): this is what a 3D provider reuses.
import { ATTACK_BY_CLASS, DEATH } from '../core/finishers'
import { generateRoster } from '../core/roster'
import type { PieceType, WeaponClass } from '../core/types'
import { appearanceOf, SKIN } from './appearance'
import { attackClip, deathClip, REACTION_CLIPS, sampleClip } from './clips'
import { planCapture } from '../presenters/choreo'

const ok = (c: unknown, m: string) => { if (!c) { console.error('FAIL:', m); process.exit(1) } }

// Every finisher the core can pick must resolve to a clip (bespoke or fallback).
for (const cls of Object.keys(ATTACK_BY_CLASS) as WeaponClass[])
  for (const v of ATTACK_BY_CLASS[cls]) ok(attackClip(v.id, cls).keys.length >= 3, `attack clip ${v.id}`)
for (const t of Object.keys(DEATH) as PieceType[])
  for (const v of DEATH[t]) ok(deathClip(v.id).keys.length >= 2, `death clip ${v.id}`)

// Attacks start and end at rest (no pop when handing back to idle); deaths start at rest.
for (const id of ['slash', 'cleave', 'smash', 'lance', 'shoot', 'throttle']) {
  const c = attackClip(id)
  for (const p of [0, 1]) for (const [j, v] of Object.entries(sampleClip(c, p))) ok(Math.abs(v) < 1e-9, `${id} not at rest at ${p}: ${j}=${v}`)
}
for (const id of ['collapse', 'scream', 'ragdoll']) for (const [j, v] of Object.entries(sampleClip(deathClip(id), 0))) ok(Math.abs(v) < 1e-9, `${id} start ${j}`)

// Reactions loop: the last frame must equal the first or the cheer/mourn would visibly pop every cycle.
for (const [name, c] of Object.entries(REACTION_CLIPS)) {
  const a = sampleClip(c, 0), b = sampleClip(c, 1)
  for (const key of Object.keys(a) as (keyof typeof a)[]) ok(Math.abs(a[key] - b[key]) < 1e-9, `${name} loops seamlessly (${key})`)
}
ok(sampleClip(REACTION_CLIPS.cheer, 0.25).armF > 2.5, 'cheer raises the weapon arm')
ok(sampleClip(REACTION_CLIPS.mourn, 0.5).head > 0.4, 'mourn bows the head')

// Sampling is continuous and finite.
for (const id of ['slash', 'ragdoll']) {
  const c = id === 'slash' ? attackClip(id) : deathClip(id)
  let prev = sampleClip(c, 0)
  for (let i = 1; i <= 200; i++) {
    const cur = sampleClip(c, i / 200)
    for (const k of Object.keys(cur) as (keyof typeof cur)[]) { ok(Number.isFinite(cur[k]), 'finite'); ok(Math.abs(cur[k] - prev[k]) < 0.5, `jump in ${id}.${k}`) }
    prev = cur
  }
}

// Appearance: deterministic, every piece type distinguishable, side stays readable, scale by rank.
const roster = generateRoster(12345)
const chars = Object.values(roster.characters)
for (const c of chars) {
  const a = appearanceOf(c, c.baseType, c.color), b = appearanceOf(c, c.baseType, c.color)
  ok(JSON.stringify(a) === JSON.stringify(b), 'appearance deterministic ' + c.id)
  ok(a.weapon === c.weapon.class && a.gender === c.gender && a.pieceType === c.baseType, 'appearance mirrors character')
}
const lum = (c: number) => ((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11
const w = chars.filter((c) => c.color === 'w').map((c) => lum(appearanceOf(c, c.baseType, 'w').outfit))
const bk = chars.filter((c) => c.color === 'b').map((c) => lum(appearanceOf(c, c.baseType, 'b').outfit))
ok(Math.min(...w) > Math.max(...bk), 'white outfits are all lighter than black outfits')
const sc = (t: PieceType) => appearanceOf(chars.find((c) => c.baseType === t)!, t, 'w').scale
ok(sc('p') < sc('n') && sc('n') < sc('r') && sc('r') < sc('q') && sc('q') < sc('k'), 'scale grows with rank')
// No skin tone may be so dark that the face reads as a flat black blob next to its own outline.
ok(Math.min(...SKIN.map(lum)) > 60, 'darkest skin tone is a readable brown')
const skins = new Set(chars.map((c) => appearanceOf(c, c.baseType, c.color).skin))
ok(skins.size >= 5, 'skin variety')

// Choreography plan.
const full = planCapture({ gore: 'full', victimScreenRow: 3 }), off = planCapture({ gore: 'off', victimScreenRow: 6 })
ok(full.stain && full.particles === 'blood' && full.shake && !full.bannerOnTop, 'full plan (banner below an upper-half victim)')
ok(!off.stain && off.particles === 'dust' && off.crumble && !full.crumble && !off.shake && off.flash === null && off.bannerOnTop, 'off plan: no blood, the victim crumbles')
const carved = planCapture({ gore: 'full', victimScreenRow: 3, carved: true }), slow = planCapture({ gore: 'full', victimScreenRow: 3, tempo: 2 })
ok(carved.crumble && !carved.stain && carved.particles === 'dust', 'carved pieces crumble instead of bleeding')
ok(slow.attackMs === full.attackMs * 2 && slow.lungeMs === full.lungeMs * 2, 'capture speed stretches every phase')
ok(off.lungeMs < full.lungeMs && off.attackMs < full.attackMs && off.bannerMs < full.bannerMs, 'off is quicker (the crumble itself keeps its time)')
console.log('RIG TESTS PASSED')
