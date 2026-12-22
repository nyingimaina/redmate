// Plays the duel with Three.js in a full-screen overlay. Loaded lazily, only when a game ends (or
// from the preview button), so the 2D game never pays for it.
import * as THREE from 'three'
import { makeCtx, buildChain } from '../audio/engine'
import type { Ctx } from '../audio/engine'
import { bodyFall, clang, impactSound, swoosh } from '../audio/impacts'
import { buzz, type Buzz } from '../ui/haptics'
import type { Appearance } from '../rig/types'
import type { Color } from '../core/types'
import { actorsAt, buildDuel, cameraAt, FREEZE_MS, healthAt, lerp, other, ramp, realAt, sign, worldAt, type Cue, type Duel, type DuelPlan, type Shot, type Strike, type Vec3 } from './duel'
import { BlockPerformer, disposeFighterMaterials } from './fighter'
import { Human, loadHumans } from './human'
import type { Part, Performer } from './performer'

export interface CineSpec extends DuelPlan {
  white: Appearance
  black: Appearance
  names: Record<Color, string>
  title: string
  line: string
  gore: 'full' | 'cartoon' | 'off'
  /** 0 = silent. */
  volume: number
}
export interface CineStats { frames: number; avg: number; p95: number; worst: number; slow: number }

const AMBIENT = 12
const EMBERS = 260
const SIDES = ['w', 'b'] as const

/** Deterministic noise so the scene is identical on every replay. */
const rand = (i: number, salt: number) => { const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return x - Math.floor(x) }
const face = (c: Color) => -sign(c) // the way this king faces along x

function skyTexture() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256
  const g = c.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, 0, 256)
  for (const [at, col] of [[0, '#07040a'], [0.38, '#1c0a10'], [0.5, '#8a2c14'], [0.56, '#d9772a'], [0.62, '#3a150e'], [1, '#0a0506']] as const) grad.addColorStop(at, col)
  g.fillStyle = grad; g.fillRect(0, 0, 4, 256)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return t
}

interface Burst { at: number; pos: THREE.Vector3; dir: THREE.Vector3; speed: number; spread: number; count: number; spark?: boolean }
interface Severed { part: Part; at: number; piece: THREE.Group; from: THREE.Vector3; vel: THREE.Vector3; rest: number; lands: number; spin: THREE.Vector3; stump: THREE.Mesh }

export class CineScene {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80)
  readonly duel: Duel
  private kings: Record<Color, Performer>
  private contacts: Record<'duel' | 'finish', Record<Color, Partial<Record<Strike, { hit: number; tip: THREE.Vector3 }>>>> = { duel: { w: {}, b: {} }, finish: { w: {}, b: {} } }
  private severed: Severed[] = []
  private chunks: THREE.Mesh[] = []
  private chunkFrom = new THREE.Vector3()
  private bursts: Burst[] = []
  private drops!: THREE.InstancedMesh
  private splats!: THREE.InstancedMesh
  private sparks!: THREE.InstancedMesh
  private embers: THREE.Points
  private smoke: THREE.Sprite[] = []
  private shadows: Record<Color, THREE.Mesh>
  private dummy = new THREE.Object3D()

  constructor(readonly spec: CineSpec, humans?: Awaited<ReturnType<typeof loadHumans>>) {
    this.duel = buildDuel(spec)
    const s = this.scene
    s.background = new THREE.Color(0x0a0506)
    s.fog = new THREE.Fog(0x2a0f0c, 8, 24)
    s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 16, 12), new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false })))
    // Lighting does the grading: dim cool fill, warm key, hard warm rim from the sunset behind.
    s.add(new THREE.HemisphereLight(0x8899cc, 0x1a0806, 0.85))
    const key = new THREE.DirectionalLight(0xffd9b0, 1.4); key.position.set(2, 4, 5); s.add(key)
    const rim = new THREE.DirectionalLight(0xff7a2a, 3); rim.position.set(-1, 2.2, -5); s.add(rim)
    const back = new THREE.DirectionalLight(0x5a7dff, 1.1); back.position.set(5, 1.5, -2); s.add(back)

    const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.08, 1), new THREE.MeshLambertMaterial(), 100)
    for (let i = 0; i < 100; i++) {
      this.dummy.position.set((i % 10) - 4.5, -0.04, Math.floor(i / 10) - 4.5)
      this.dummy.updateMatrix()
      tiles.setMatrixAt(i, this.dummy.matrix)
      tiles.setColorAt(i, new THREE.Color(((i % 10) + Math.floor(i / 10)) % 2 ? 0x3b2619 : 0x8d7556))
    }
    s.add(tiles)

    // Realistic bodies when their files loaded; the code-built figures otherwise.
    const cast = (look: Appearance): Performer => (humans ? new Human(humans, look) : new BlockPerformer(look))
    this.kings = { w: cast(spec.white), b: cast(spec.black) }
    const blob = new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.4, depthWrite: false })
    const shadow = () => { const m = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), blob); m.rotation.x = -Math.PI / 2; m.position.y = 0.011; s.add(m); return m }
    this.shadows = { w: shadow(), b: shadow() }
    for (const c of SIDES) {
      this.kings[c].root.rotation.y = c === 'w' ? 0 : Math.PI
      s.add(this.kings[c].root)
    }

    const pos = new Float32Array(EMBERS * 3)
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    this.embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xffa040, size: 0.03, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }))
    this.embers.frustumCulled = false
    s.add(this.embers)
    this.smokeSprites()
    this.solveContacts(!!humans)
    this.cutParts()
    this.planBursts()
    this.buildParticles()
  }

  get duration() { return this.duel.duration }

  /** For each swing find the moment the weapon is best placed, so blows land instead of passing by. */
  private solveContacts(real: boolean) {
    const { duel, spec } = this
    const loser = other(spec.winner)
    const solve = (c: Color, act: Strike, aimY: number, aim?: [number, number]) => {
      const k = this.kings[c]
      k.root.position.set(0, 0, 0); k.root.rotation.set(0, 0, 0)
      let best = { hit: 0.5, tip: new THREE.Vector3(0.8, aimY, 0) }, gap = Infinity
      for (let i = 0; i <= 22; i++) {
        const hit = 0.2 + (0.55 * i) / 22
        k.hitAt[act] = hit
        k.pose({ act, p: 1, after: 0, mix: 1, aim })
        const at = k.tip.getWorldPosition(new THREE.Vector3())
        const g = Math.abs(at.y - aimY) - at.x * 0.6 + Math.abs(at.z) * 0.3
        if (g < gap) { gap = g; best = { hit, tip: at } }
        if (!real) break
      }
      k.root.rotation.y = c === 'w' ? 0 : Math.PI
      return best
    }
    for (const c of SIDES) for (const act of ['slashA', 'slashB', 'slashC', 'heavy', 'thrust', 'shove'] as const) this.contacts.duel[c][act] = solve(c, act, 1.25)

    // The finisher aims at wherever the loser's body actually is when the blow arrives.
    this.place(duel.killAt - 1)
    const target = this.kings[loser]
    const neck = target.point('neck').y, chest = target.point('chest').y, head = target.point('head').y
    const w = spec.winner
    if (spec.finisher === 'behead') this.contacts.finish[w].slashB = solve(w, 'slashB', neck + 0.03)
    if (spec.finisher === 'crush') this.contacts.finish[w].heavy = solve(w, 'heavy', head + 0.05)
    if (spec.finisher === 'impale') this.contacts.finish[w].thrust = solve(w, 'thrust', chest, [1, 0])
    if (spec.finisher === 'execute') this.contacts.finish[w].thrust = solve(w, 'thrust', neck - 0.25, [0.35, -1])
    if (spec.finisher === 'disarm') {
      this.contacts.finish[w].thrust = solve(w, 'thrust', chest, [1, 0])
      this.place(duel.finishAt + 640)
      this.contacts.finish[w].slashA = solve(w, 'slashA', target.point('arm').y)
    }
  }

  /** Pose both kings at scene time w. */
  private place(w: number) {
    const actors = actorsAt(this.duel, w)
    const phase = w < this.duel.finishAt || this.spec.mode === 'draw' ? 'duel' : 'finish'
    for (const c of SIDES) {
      const a = actors[c], k = this.kings[c]
      const act = a.pose.act as Strike
      const contact = this.contacts[phase][c][act] ?? this.contacts.duel[c][act]
      if (contact) k.hitAt[act] = contact.hit
      k.pose(a.pose)
      let x = a.x, z = 0
      if (a.lunge > 0 && contact) {
        const foe = actors[other(c)].x, f = face(c)
        x = lerp(a.x, foe - f * (0.08 + contact.tip.x), a.lunge)
        x = f > 0 ? Math.min(x, foe - 0.5) : Math.max(x, foe + 0.5) // never walk through each other
        z = Math.max(-0.6, Math.min(0.6, -f * contact.tip.z)) * a.lunge
      }
      k.root.position.set(x, a.lift, z)
      k.root.rotation.set(0, c === 'w' ? 0 : Math.PI, a.lean) // all three: posing leaves the angles in another form
      k.root.updateMatrixWorld(true)
      this.shadows[c].position.set(x, 0.011, z)
    }
    if (phase === 'finish') this.skewer(w)
  }

  /** While a thrust is home, the loser hangs on the blade, wherever the blade goes. */
  private skewer(w: number) {
    const { spec, duel } = this
    if (spec.finisher !== 'impale' && spec.finisher !== 'disarm') return
    const k = w - duel.killAt
    const held = ramp(k, -90, 0) * (1 - ramp(k, 1400, 1800))
    if (held <= 0) return
    const winner = this.kings[spec.winner], loser = this.kings[other(spec.winner)]
    const tip = winner.tip.getWorldPosition(new THREE.Vector3())
    const chest = loser.point('chest')
    // The point goes in at the chest and out a hand's breadth behind.
    const dx = tip.x - face(spec.winner) * 0.2 - chest.x
    const root = loser.root
    root.position.x += dx * held
    root.position.z += (tip.z - chest.z) * held
    root.position.y += Math.max(-0.1, Math.min(0.5, tip.y - chest.y)) * held
    root.updateMatrixWorld(true)
    this.shadows[other(spec.winner)].position.set(root.position.x, 0.011, root.position.z)
  }

  private cutParts() {
    const { spec, duel } = this
    if (spec.mode === 'draw' || spec.gore === 'off') return
    const loser = other(spec.winner), victim = this.kings[loser], away = sign(loser)
    const sever = (part: Part, at: number, vel: THREE.Vector3, rest: number, spin: THREE.Vector3) => {
      this.place(at)
      const from = victim.point(part === 'head' ? 'head' : 'arm')
      const piece = victim.cut(part)
      if (!piece) return
      piece.visible = false
      const start = piece.position.clone()
      const G = 7
      const lands = (vel.y + Math.sqrt(vel.y * vel.y + 2 * G * Math.max(0, start.y - rest))) / G
      const stump = new THREE.Mesh(new THREE.SphereGeometry(part === 'head' ? 0.06 : 0.045, 10, 8), new THREE.MeshLambertMaterial({ color: spec.gore === 'full' ? 0x6e050a : 0xffd23f }))
      stump.visible = false
      this.scene.add(piece, stump)
      this.severed.push({ part, at, piece, from: start.lengthSq() ? start : from, vel, rest, lands, spin, stump })
    }
    if (spec.finisher === 'behead') sever('head', duel.killAt, new THREE.Vector3(-away * 0.55, 2.3, 1.15), 0.13, new THREE.Vector3(1.5, 0, -away * 5))
    if (spec.finisher === 'disarm') sever('arm', duel.finishAt + 650, new THREE.Vector3(away * 0.2, 1.8, 1.3), 0.08, new THREE.Vector3(4, 2, 0))
    if (spec.finisher === 'crush') { // the head is simply gone: pieces of it and of the helmet fly
      this.place(duel.killAt)
      this.chunkFrom.copy(victim.point('head'))
      const colours = [0x8a0a10, 0x5c0509, 0xd8cfc0, spec.winner === 'w' ? 0x3a0a0c : 0xbfb49a]
      for (let i = 0; i < 22; i++) {
        const m = new THREE.Mesh(new THREE.TetrahedronGeometry(0.03 + rand(i, 31) * 0.045), new THREE.MeshLambertMaterial({ color: spec.gore === 'full' ? colours[i % 4] : 0xffd23f }))
        m.visible = false
        this.scene.add(m)
        this.chunks.push(m)
      }
    }
  }

  private planBursts() {
    const { spec, duel } = this
    const bleed = spec.gore !== 'off'
    const loser = other(spec.winner)
    const add = (at: number, pos: THREE.Vector3, dir: Vec3, speed: number, spread: number, count: number, spark = false) => {
      if (spark || bleed) this.bursts.push({ at, pos: pos.clone(), dir: new THREE.Vector3(...dir), speed, spread, count, spark })
    }
    for (const cue of duel.cues) {
      if (cue.kind === 'clang') {
        this.place(cue.world)
        const tip = this.kings[cue.by ?? 'w'].tip.getWorldPosition(new THREE.Vector3())
        add(cue.world, tip, [0, 0.6, 0.3], 2.2, 2.4, 24, true)
      } else if (cue.kind === 'hit' && cue.on) {
        this.place(cue.world)
        add(cue.world, this.kings[cue.on].point('chest'), [sign(cue.on), 0.5, 0], 1.6, 1.3, 34)
      }
    }
    if (spec.mode === 'draw') return
    const away = sign(loser), victim = this.kings[loser]
    const spurts = (from: number, to: number, at: 'neck' | 'chest' | 'arm' | 'head', dir: Vec3, speed: number, count: number) => {
      for (let w = from; w < to; w += 110) {
        this.place(w)
        add(w, victim.point(at), dir, speed * (0.7 + 0.5 * Math.abs(Math.sin(w / 140))) * (1 - 0.6 * (w - from) / (to - from)), 0.5, count)
      }
    }
    const k = duel.killAt
    this.place(k)
    if (spec.finisher === 'behead') {
      add(k, victim.point('neck'), [away * 0.4, 1, 0], 2.6, 1.6, 90)
      spurts(k + 60, k + 1900, 'neck', [away * 0.15, 1, 0], 2.8, 9)
    } else if (spec.finisher === 'crush') {
      add(k, victim.point('head'), [away * 0.3, 0.6, 0], 2.6, 3.4, 150)
      spurts(k + 80, k + 1300, 'neck', [away * 0.1, 1, 0], 1.6, 7)
    } else if (spec.finisher === 'execute') {
      add(k, victim.point('neck'), [away * 0.2, 1, 0], 2.2, 2, 100)
      spurts(k + 80, k + 1500, 'neck', [0, 1, 0.3], 1.5, 7)
    } else {
      add(k, victim.point('chest'), [away, 0.25, 0], 3, 0.9, 110) // out the back
      spurts(k + 90, k + 1500, 'chest', [away * 0.2, -0.3, 0.2], 0.9, 6)
      if (spec.finisher === 'disarm') {
        this.place(duel.finishAt + 650)
        add(duel.finishAt + 650, victim.point('arm'), [away * 0.3, 0.7, 0.8], 2.2, 1.5, 60)
        spurts(duel.finishAt + 720, k - 100, 'arm', [0, 0.1, 0.8], 1.4, 6)
      }
    }
  }

  private buildParticles() {
    const total = (spark: boolean) => Math.max(1, this.bursts.reduce((n, b) => n + (!!b.spark === spark ? b.count : 0), 0))
    const colour = this.spec.gore === 'full' ? 0x9c0b12 : 0xffd23f
    this.drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.03, 0), new THREE.MeshBasicMaterial({ color: colour }), total(false))
    this.splats = new THREE.InstancedMesh(new THREE.CircleGeometry(0.045, 9), new THREE.MeshBasicMaterial({ color: this.spec.gore === 'full' ? 0x52040a : colour, transparent: true, opacity: 0.85, depthWrite: false }), total(false))
    this.sparks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.018, 0), new THREE.MeshBasicMaterial({ color: 0xffd27a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }), total(true))
    for (const m of [this.drops, this.splats, this.sparks]) { m.frustumCulled = false; this.scene.add(m) }
  }

  private particles(w: number) {
    const up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3()
    const d = this.dummy
    const put = (mesh: THREE.InstancedMesh, i: number) => { d.updateMatrix(); mesh.setMatrixAt(i, d.matrix) }
    let drop = 0, spark = 0, seed = 0
    for (const b of this.bursts) {
      // A touch of spread at once, so the freeze catches a burst and not a dot.
      const age = w < b.at ? -1 : (w - b.at) / 1000 + 0.09
      for (let n = 0; n < b.count; n++, seed++) {
        const speed = b.speed * (0.35 + rand(seed, 6))
        v.set(b.dir.x + (rand(seed, 5) - 0.5) * b.spread, b.dir.y + (rand(seed, 8) - 0.5) * b.spread, b.dir.z + (rand(seed, 9) - 0.5) * b.spread).normalize().multiplyScalar(speed)
        const G = 5.2, size = 0.35 + rand(seed, 10) * 0.9
        if (b.spark) {
          const live = age >= 0 && age < 0.45 ? 1 - age / 0.45 : 0
          const t = Math.max(0, age)
          d.position.set(b.pos.x + v.x * t, b.pos.y + v.y * t - 0.5 * G * t * t, b.pos.z + v.z * t)
          d.quaternion.setFromUnitVectors(up, v.clone().normalize())
          d.scale.set(live * 0.5, live * 4, live * 0.5)
          put(this.sparks, spark++)
          continue
        }
        const lands = (v.y + Math.sqrt(v.y * v.y + 2 * G * Math.max(0, b.pos.y - 0.02))) / G
        const t = Math.max(0, Math.min(age, lands))
        d.position.set(b.pos.x + v.x * t, Math.max(0.02, b.pos.y + v.y * t - 0.5 * G * t * t), b.pos.z + v.z * t)
        const flying = age >= 0 && age < lands ? size : 0
        d.quaternion.setFromUnitVectors(up, new THREE.Vector3(v.x, v.y - G * t, v.z).normalize())
        d.scale.set(flying * 0.6, flying * (1 + speed * 0.35), flying * 0.6)
        put(this.drops, drop)
        const stain = age >= lands ? size * (1 + Math.min(1, (age - lands) * 2)) : 0
        d.position.set(b.pos.x + v.x * lands, 0.012 + (drop % 300) * 0.000015, b.pos.z + v.z * lands)
        d.rotation.set(-Math.PI / 2, 0, rand(seed, 21) * Math.PI)
        d.scale.set(stain * (1 + rand(seed, 22)), stain, 1)
        put(this.splats, drop++)
      }
    }
    for (const m of [this.drops, this.splats, this.sparks]) m.instanceMatrix.needsUpdate = true
  }

  private pieces(w: number) {
    const loser = other(this.spec.winner), victim = this.kings[loser]
    for (const s of this.severed) {
      const gone = w >= s.at
      victim.setCut(s.part, gone)
      s.piece.visible = s.stump.visible = gone
      if (!gone) continue
      const a = Math.min((w - s.at) / 1000 + 0.11, s.lands)
      s.piece.position.set(s.from.x + s.vel.x * a, Math.max(s.rest, s.from.y + s.vel.y * a - 3.5 * a * a), s.from.z + s.vel.z * a)
      s.piece.rotation.set(s.spin.x * a, s.spin.y * a, s.spin.z * a)
      s.stump.position.copy(victim.point(s.part === 'head' ? 'neck' : 'arm'))
    }
    if (!this.chunks.length) return
    const gone = w >= this.duel.killAt
    victim.setCut('head', gone)
    this.chunks.forEach((m, i) => {
      m.visible = gone
      if (!gone) return
      const vel = new THREE.Vector3((rand(i, 32) - 0.4) * 3 * sign(loser), 0.5 + rand(i, 33) * 2.8, (rand(i, 34) - 0.5) * 2.6)
      const lands = (vel.y + Math.sqrt(vel.y * vel.y + 14 * this.chunkFrom.y)) / 7
      const a = Math.min((w - this.duel.killAt) / 1000 + 0.09, lands)
      m.position.set(this.chunkFrom.x + vel.x * a, Math.max(0.03, this.chunkFrom.y + vel.y * a - 3.5 * a * a), this.chunkFrom.z + vel.z * a)
      m.rotation.set(a * 9 * rand(i, 35), a * 7 * rand(i, 36), i)
    })
  }

  private smokeSprites() {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64
    const g = canvas.getContext('2d')!
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.5, 'rgba(255,255,255,0.45)'); grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64)
    const soft = new THREE.CanvasTexture(canvas)
    for (let i = 0; i < AMBIENT; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: 0x6b4a44, transparent: true, opacity: 0.22, depthWrite: false }))
      this.scene.add(sp)
      this.smoke.push(sp)
    }
  }

  private atmosphere(w: number) {
    this.smoke.forEach((sp, i) => {
      const drift = w * 0.00006 * (0.5 + rand(i, 11))
      sp.position.set(((rand(i, 12) * 9 + drift) % 9) - 4.5, 0.2 + rand(i, 13) * 0.45, -1.2 - rand(i, 14) * 3)
      sp.scale.set(2.2 + rand(i, 15), 0.9 + rand(i, 16) * 0.5, 1)
    })
    const e = this.embers.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < EMBERS; i++) {
      const rise = (rand(i, 1) * 3.4 + w * 0.00022 * (0.4 + rand(i, 2))) % 3.4
      e.setXYZ(i, (rand(i, 3) - 0.5) * 9 + Math.sin(w / 900 + i) * 0.12, rise, (rand(i, 4) - 0.5) * 7)
    }
    e.needsUpdate = true
  }

  /** Pose everything for real time t (ms). A pure function of t, so scrubbing and replay are exact. */
  renderState(t: number): Shot & { world: number } {
    const world = worldAt(this.duel, t)
    this.place(world)
    this.pieces(world)
    this.particles(world)
    this.atmosphere(world)
    const shot = cameraAt(this.duel, t)
    const aspect = this.camera.aspect
    const pull = Math.max(1, Math.pow(1.35 / aspect, 0.75)) // portrait phones: step back so both fit
    const look = new THREE.Vector3(...shot.look)
    this.camera.position.set(...shot.pos).sub(look).multiplyScalar(pull).add(look)
    this.camera.position.y = Math.max(0.35, this.camera.position.y) // stepping back from a low angle must not go under the floor
    const since = world - this.duel.killAt
    if (since >= 0 && since < 260 && !shot.frozen) this.camera.position.y += Math.sin(since * 0.11) * 0.07 * (1 - since / 260) // shake
    this.camera.lookAt(look)
    return { ...shot, world }
  }

  dispose() {
    this.kings.w.dispose(); this.kings.b.dispose(); disposeFighterMaterials()
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
        o.geometry.dispose()
        for (const m of [o.material].flat()) { (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose() }
      }
    })
  }
}

const BUZZ: Partial<Record<Cue['kind'], Buzz>> = { clang: 'step', hit: 'blade', sever: 'blunt', crush: 'blunt', stab: 'blade', fall: 'fall', thud: 'step' }

/** The whole soundtrack is rendered once, ahead of playback, so nothing is synthesised live during the scene. */
async function renderSound(duel: Duel, wet: boolean): Promise<AudioBuffer> {
  const sr = 32000
  const ac = new OfflineAudioContext(1, Math.ceil(sr * (duel.duration / 1000 + 1)), sr)
  const chain = buildChain(ac)
  const out = chain.input
  const hit = (fn: (c: Ctx) => void, ms: number, pitch = 1, seed = 23) => fn(makeCtx(ac, out, { t0: ms / 1000, p: pitch, seed }))
  const tone = (f0: number, f1: number, from: number, to: number, gain: number) => {
    const o = ac.createOscillator(), g = ac.createGain()
    o.frequency.setValueAtTime(f0, from / 1000); o.frequency.exponentialRampToValueAtTime(f1, to / 1000)
    g.gain.setValueAtTime(0.0001, from / 1000); g.gain.linearRampToValueAtTime(gain, from / 1000 + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, to / 1000)
    o.connect(g); g.connect(out); o.start(from / 1000); o.stop(to / 1000 + 0.05)
  }
  const drum = (ms: number, gain: number) => tone(95, 42, ms, ms + 420, gain)
  // War drums under the whole fight, quickening until the blow.
  const kill = duel.plan.mode === 'draw' ? duel.duration : realAt(duel, duel.finishAt)
  for (let t = 200, i = 0; t < kill - 400; i++, t += lerp(900, 420, t / kill)) drum(t, i % 2 ? 0.25 : 0.45)
  duel.cues.forEach((c, i) => {
    switch (c.kind) {
      case 'step': drum(c.t, 0.3); break
      case 'swing': hit(swoosh, c.t, 1, i); break
      case 'clang': hit(clang, c.t, 0.9 + rand(i, 40) * 0.25, i); break
      case 'hit': hit((x) => impactSound(x, 'blade', wet), c.t, 1, i); break
      case 'thud': hit((x) => bodyFall(x, false), c.t, 1.1, i); break
      case 'sever': hit((x) => impactSound(x, 'blade', wet), c.t, 0.8, i); hit((x) => impactSound(x, 'unarmed', wet), c.t + 30, 0.9, i + 1); break
      case 'crush': hit((x) => impactSound(x, 'blunt', wet), c.t, 0.75, i); hit((x) => impactSound(x, 'blunt', wet), c.t + 70, 1.2, i + 1); break
      case 'stab': hit((x) => impactSound(x, 'polearm', wet), c.t, 0.85, i); break
      case 'fall': hit((x) => bodyFall(x, wet && duel.plan.mode !== 'draw'), c.t, 0.85, i); break
      case 'riser': tone(60, 240, c.t, realAt(duel, duel.killAt), 0.22); tone(52, 44, realAt(duel, duel.killAt) + 150, realAt(duel, duel.killAt) + FREEZE_MS, 0.45); break
      case 'victory': for (const [n, f] of [196, 247, 294, 392].entries()) tone(f, f * 1.005, c.t + n * 110, c.t + 1500, 0.1); break
    }
  })
  return ac.startRendering()
}

function el(tag: string, cls: string, parent: HTMLElement, text = '') {
  const e = document.createElement(tag); e.className = cls; e.textContent = text; parent.appendChild(e)
  return e
}

/** Show the duel full screen; resolves when the viewer continues (or skips). */
export async function playCinematic(spec: CineSpec, audio?: AudioContext, ready?: () => Promise<void>): Promise<CineStats> {
  const root = el('div', 'cine', document.body)
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'The final duel')
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
  renderer.domElement.className = 'cine-canvas'
  root.appendChild(renderer.domElement)
  el('div', 'cine-vignette', root)
  const flash = el('div', 'cine-flash', root)
  const hud = el('div', 'cine-hud', root)
  const bars = {} as Record<Color, HTMLElement>
  for (const c of SIDES) {
    const side = el('div', `cine-bar ${c === 'w' ? 'white' : 'black'}`, hud)
    el('b', '', side, c === 'w' ? 'White' : 'Black')
    bars[c] = el('div', 'cine-life', side)
    el('u', '', bars[c]); el('s', '', bars[c]) // the pale trail behind, then what is left
  }
  const shout = el('div', 'cine-shout', root)
  const card = el('div', 'cine-card', root)
  const winner = spec.winner === 'w' ? 'White' : 'Black'
  el('b', '', card, spec.mode === 'draw' ? spec.title : `${winner} wins`); el('i', '', card, spec.mode === 'draw' ? spec.line : `${spec.title} · ${spec.line}`)
  const stat = el('div', 'cine-stats', root)
  const actions = el('div', 'cine-actions', root)
  const again = el('button', '', actions, 'Watch again')
  const done = el('button', '', actions, 'Skip')

  const humans = await loadHumans().catch((e) => { console.warn('[cine] realistic bodies unavailable, using block figures', e); return undefined })
  const shot = new CineScene(spec, humans)
  const total = shot.duration
  const fit = () => {
    renderer.setSize(root.clientWidth, root.clientHeight, false)
    shot.camera.aspect = root.clientWidth / Math.max(1, root.clientHeight)
    shot.camera.updateProjectionMatrix()
  }
  fit()
  window.addEventListener('resize', fit)
  // Warm up: compile shaders and render the soundtrack before the clock starts, so neither hitches.
  shot.renderState(0); renderer.compile(shot.scene, shot.camera)
  const sound = audio && spec.volume > 0 ? await renderSound(shot.duel, spec.gore !== 'off').catch(() => undefined) : undefined

  let source: AudioBufferSourceNode | undefined
  const playSound = () => {
    source?.stop()
    if (!sound || !audio) return
    void audio.resume()
    const g = audio.createGain(); g.gain.value = spec.volume; g.connect(audio.destination)
    source = audio.createBufferSource(); source.buffer = sound; source.connect(g); source.start()
  }

  const cues = shot.duel.cues
  let thumped = 0
  let start = 0, last = 0, raf = 0, finished = false
  const gaps: number[] = []
  const stats = (): CineStats => {
    const s = [...gaps].sort((a, b) => a - b)
    const r = (x = 0) => Math.round(x * 10) / 10
    return { frames: s.length, avg: r(s.reduce((a, b) => a + b, 0) / (s.length || 1)), p95: r(s[Math.floor(s.length * 0.95)]), worst: r(s[s.length - 1]), slow: s.filter((g) => g > 34).length }
  }
  const killAt = realAt(shot.duel, shot.duel.killAt)
  const draw = (t: number) => {
    const f = shot.renderState(t)
    renderer.render(shot.scene, shot.camera)
    const sinceKill = t - killAt
    flash.style.opacity = String(spec.mode !== 'draw' && sinceKill >= 0 && sinceKill < 170 ? 0.75 * (1 - sinceKill / 170) : 0)
    root.classList.toggle('frozen', f.frozen)
    const d = shot.duel
    for (const c of SIDES) {
      const left = healthAt(d, c, f.world)
      bars[c].style.setProperty('--left', `${Math.round(left * 100)}%`)
      bars[c].classList.toggle('low', left < 0.25)
    }
    const word = f.world > d.intro - 600 && f.world < d.intro + 500 ? 'Fight!' : spec.mode !== 'draw' && f.world > d.finishAt && f.world < d.killAt - 350 ? 'Finish the king!' : ''
    if (word && shout.textContent !== word) shout.textContent = word
    shout.classList.toggle('on', !!word)
    card.classList.toggle('on', f.title)
  }
  const loop = (now: number) => {
    if (!start) start = now
    else gaps.push(now - last)
    last = now
    const t = now - start
    draw(Math.min(t, total))
    for (; thumped < cues.length && t >= cues[thumped]!.t; thumped++) { const kind = BUZZ[cues[thumped]!.kind]; if (kind) buzz(kind) }
    if (t < total) { raf = requestAnimationFrame(loop); return }
    finished = true
    const s = stats()
    console.log(`[cine] frames=${s.frames} avg=${s.avg}ms p95=${s.p95}ms worst=${s.worst}ms over34ms=${s.slow} size=${renderer.domElement.width}x${renderer.domElement.height}`)
    stat.textContent = `${s.frames} frames · avg ${s.avg} ms · 95% under ${s.p95} ms · worst ${s.worst} ms`
    root.classList.add('ended')
    done.textContent = 'Continue'
  }
  const run = () => {
    cancelAnimationFrame(raf)
    start = 0; thumped = 0; finished = false; gaps.length = 0
    root.classList.remove('ended'); done.textContent = 'Skip'; stat.textContent = ''
    playSound()
    raf = requestAnimationFrame(loop)
  }
  await ready?.() // lift whatever covered the wait, then start the clock
  if (import.meta.env.DEV) (window as unknown as { __cine?: unknown }).__cine = { scene: shot, draw, total, finished: () => finished, hold: () => cancelAnimationFrame(raf) }
  run()

  return new Promise((resolve) => {
    const close = () => {
      cancelAnimationFrame(raf)
      source?.stop()
      navigator.vibrate?.(0)
      window.removeEventListener('resize', fit)
      window.removeEventListener('keydown', key)
      shot.dispose(); renderer.dispose(); renderer.forceContextLoss()
      root.remove()
      resolve(stats())
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', key)
    again.addEventListener('click', run)
    done.addEventListener('click', close)
  })
}
