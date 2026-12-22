// Plays the director's timeline with Three.js in a full-screen overlay. Loaded lazily, only when a
// game ends (or from the preview button), so the 2D game never pays for it.
import * as THREE from 'three'
import { makeCtx, buildChain } from '../audio/engine'
import type { Ctx } from '../audio/engine'
import { bodyFall, bowRelease, gunshot, impactSound, type ImpactKind } from '../audio/impacts'
import { RECIPES } from '../audio/recipes'
import { buzz, type Buzz } from '../ui/haptics'
import { attackClip } from '../rig/clips'
import type { Appearance } from '../rig/types'
import type { WeaponClass } from '../core/types'
import { BEATS, SHOT_MS, shotFrame, type Blocking, type Frame, type ShotKind } from './director'
import { BlockPerformer, disposeFighterMaterials } from './fighter'
import { Human, loadHumans } from './human'
import type { Performer } from './performer'

export interface CineSpec {
  attacker: Appearance
  victim: Appearance
  attackId: string
  deathId: string
  weapon: WeaponClass
  title: string
  line: string
  gore: 'full' | 'cartoon' | 'off'
  /** 0 = silent. */
  volume: number
  firearm?: boolean
  /** What kind of shot this is; the finishing blow when omitted. */
  shot?: ShotKind
  /** Which of the replay's camera set-ups to use. */
  angle?: number
  /** Small line under a replay shot. */
  caption?: string
}
export interface CineStats { frames: number; avg: number; p95: number; worst: number; slow: number }

const AMBIENT = 12, PUFFS = 14
const DROPS = 140
const EMBERS = 260

/** Deterministic noise so the scene is identical on every replay. */
const rand = (i: number, salt: number) => { const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return x - Math.floor(x) }

function skyTexture() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256
  const g = c.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, 0, 256)
  for (const [at, col] of [[0, '#07040a'], [0.38, '#1c0a10'], [0.5, '#8a2c14'], [0.56, '#d9772a'], [0.62, '#3a150e'], [1, '#0a0506']] as const) grad.addColorStop(at, col)
  g.fillStyle = grad; g.fillRect(0, 0, 4, 256)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return t
}

export class CineScene {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80)
  private attacker: Performer
  private victim: Performer
  private drops: THREE.InstancedMesh
  private embers: THREE.Points
  private arrow?: THREE.Group
  private hit = new THREE.Vector3(0.45, 1.25, 0.1)
  private muzzle = new THREE.Vector3(-1.9, 1.35, 0.1)
  private splats!: THREE.InstancedMesh
  private smoke: THREE.Sprite[] = []
  private flashSprite!: THREE.Sprite
  private flashLight = new THREE.PointLight(0xffb45a, 0, 5)
  private endX = -2.1 // where the attacker stops (ranged: stays back)
  private endZ = 0 // side-step so a swing that travels off-line still lands on the body
  private readonly blocking: Blocking
  private dummy = new THREE.Object3D()
  readonly kind: ShotKind

  constructor(readonly spec: CineSpec, humans?: Awaited<ReturnType<typeof loadHumans>>) {
    this.kind = spec.shot ?? 'finish'
    const ranged = spec.weapon === 'ranged' && this.kind !== 'yield' && this.kind !== 'standoff'
    this.blocking = { impactAt: attackClip(spec.attackId, spec.weapon).keys[2]?.t ?? 0.6, ranged }
    const s = this.scene
    s.background = new THREE.Color(0x0a0506)
    s.fog = new THREE.Fog(0x2a0f0c, 7, 22)
    s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 16, 12), new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false })))
    // Lighting does the grading: dim cool fill, warm key, hard warm rim from the sunset behind.
    s.add(new THREE.HemisphereLight(0x8899cc, 0x1a0806, 0.75))
    const key = new THREE.DirectionalLight(0xffd9b0, 1.3); key.position.set(2, 4, 5); s.add(key)
    const rim = new THREE.DirectionalLight(0xff7a2a, 3.2); rim.position.set(-1, 2.2, -5); s.add(rim)
    const back = new THREE.DirectionalLight(0x5a7dff, 1.1); back.position.set(5, 1.5, -2); s.add(back)

    const tile = new THREE.BoxGeometry(1, 0.08, 1)
    const tiles = new THREE.InstancedMesh(tile, new THREE.MeshLambertMaterial(), 100)
    for (let i = 0; i < 100; i++) {
      this.dummy.position.set((i % 10) - 4.5, -0.04, Math.floor(i / 10) - 4.5)
      this.dummy.rotation.set(0, 0, 0); this.dummy.scale.setScalar(1); this.dummy.updateMatrix()
      tiles.setMatrixAt(i, this.dummy.matrix)
      tiles.setColorAt(i, new THREE.Color(((i % 10) + Math.floor(i / 10)) % 2 ? 0x3b2619 : 0x8d7556))
    }
    s.add(tiles)

    // Realistic bodies when their files loaded; the code-built figures otherwise.
    const cast = (look: Appearance) => humans ? new Human(humans, look, spec.attackId, look === spec.attacker && spec.firearm) : new BlockPerformer(look, spec.attackId, spec.deathId)
    this.attacker = cast(spec.attacker)
    this.victim = cast(spec.victim)
    this.victim.root.rotation.y = Math.PI // face the attacker
    this.victim.root.position.set(0.55, 0, 0)
    s.add(this.attacker.root, this.victim.root)
    const blob = new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.4, depthWrite: false })
    for (const f of [this.attacker, this.victim]) {
      const sh = new THREE.Mesh(new THREE.CircleGeometry(0.38, 16), blob)
      sh.rotation.x = -Math.PI / 2; sh.position.y = 0.011
      f.root.add(sh)
    }

    const colour = spec.gore === 'full' ? 0x9c0b12 : spec.gore === 'cartoon' ? 0xffd23f : 0xe8dcc8
    this.drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.035, 0), new THREE.MeshBasicMaterial({ color: colour }), DROPS)
    this.drops.frustumCulled = false
    s.add(this.drops)

    const pos = new Float32Array(EMBERS * 3)
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    this.embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xffa040, size: 0.03, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }))
    this.embers.frustumCulled = false
    s.add(this.embers)

    if (this.kind === 'finish' || this.kind === 'strike' || this.kind === 'check') this.solveContact(!!humans)
    else this.endX = this.kind === 'advance' || this.kind === 'promote' ? -1.2 : -0.75
    this.buildEffects()
    if (spec.firearm && ranged) { // where the barrel is when it fires
      this.attacker.root.position.set(-3.2 + (this.endX + 3.2), 0, 0)
      this.attacker.attack(this.blocking.impactAt * 0.8)
      this.attacker.root.updateMatrixWorld(true)
      this.attacker.tip.getWorldPosition(this.muzzle)
    }

    if (ranged) {
      this.arrow = new THREE.Group()
      if (spec.firearm) { // a tracer you can read in the freeze
        const slug = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2a0 })); slug.scale.x = 1.8
        const trail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.003, 0.55, 6), new THREE.MeshBasicMaterial({ color: 0xffb45a, transparent: true, opacity: 0.55 })); trail.rotation.z = -Math.PI / 2; trail.position.x = -0.3
        this.arrow.add(slug, trail)
      } else {
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.7, 5), new THREE.MeshLambertMaterial({ color: 0xc9a66b })); shaft.rotation.z = -Math.PI / 2
        const head = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 6), new THREE.MeshLambertMaterial({ color: 0xe6e9ee, emissive: 0x555555 })); head.rotation.z = -Math.PI / 2; head.position.x = 0.4
        this.arrow.add(shaft, head)
      }
      s.add(this.arrow)
    }
  }

  get impactAt() { return this.blocking.impactAt }

  /**
   * Make the blow actually land, whatever the weapon and clip: freeze on the frame of the swing where
   * the weapon tip is nearest the king's chest, then stand the attacker so the tip is exactly on it.
   */
  private buildEffects() {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64
    const g = canvas.getContext('2d')!
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.5, 'rgba(255,255,255,0.45)'); grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64)
    const soft = new THREE.CanvasTexture(canvas)
    const sprite = (color: number, blending: THREE.Blending = THREE.NormalBlending) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color, transparent: true, opacity: 0, depthWrite: false, blending }))
      this.scene.add(sp)
      return sp
    }
    for (let i = 0; i < AMBIENT + PUFFS; i++) this.smoke.push(sprite(i < AMBIENT ? 0x6b4a44 : 0xcfc8c0))
    this.flashSprite = sprite(0xffc46a, THREE.AdditiveBlending)
    this.scene.add(this.flashLight)
    this.splats = new THREE.InstancedMesh(new THREE.CircleGeometry(0.05, 9), new THREE.MeshBasicMaterial({ color: 0x5c0509, transparent: true, opacity: 0.85, depthWrite: false }), DROPS)
    this.splats.frustumCulled = false
    this.scene.add(this.splats)
  }

  /** Drifting battlefield smoke, plus muzzle flash and powder smoke for guns. All a function of scene time. */
  private atmosphere(f: Frame) {
    for (let i = 0; i < AMBIENT; i++) {
      const sp = this.smoke[i]!, drift = f.world * 0.00006 * (0.5 + rand(i, 11))
      sp.position.set(((rand(i, 12) * 9 + drift) % 9) - 4.5, 0.2 + rand(i, 13) * 0.45, -1 - rand(i, 14) * 3)
      sp.scale.set(2.2 + rand(i, 15), 0.9 + rand(i, 16) * 0.5, 1)
      sp.material.opacity = 0.22
    }
    const fireAt = this.blocking.impactAt * 0.8
    // Seconds of powder time since the shot; holds still while the world is frozen.
    const age = !this.spec.firearm || f.attack < fireAt ? -1 : (f.attack - fireAt) * 1.2 + Math.max(0, f.impact) / 1000
    for (let i = 0; i < PUFFS; i++) {
      const sp = this.smoke[AMBIENT + i]!
      if (age < 0) { sp.material.opacity = 0; continue }
      const spread = 1 - Math.exp(-age * 3)
      sp.position.set(this.muzzle.x + rand(i, 17) * 0.9 * spread, this.muzzle.y + (rand(i, 18) - 0.4) * 0.4 * spread + age * 0.14, this.muzzle.z + (rand(i, 19) - 0.5) * 0.5 * spread)
      sp.scale.setScalar(0.1 + spread * (0.25 + rand(i, 20) * 0.35) + age * 0.12)
      sp.material.opacity = 0.55 * Math.max(0, 1 - age / 3.2)
    }
    const flash = age >= 0 && age < 0.09 ? 1 - age / 0.09 : 0
    this.flashSprite.position.copy(this.muzzle)
    this.flashSprite.scale.setScalar(0.35 + flash * 0.4)
    this.flashSprite.material.opacity = flash
    this.flashLight.position.copy(this.muzzle)
    this.flashLight.intensity = flash * 12
  }

  private solveContact(real: boolean) {
    const aim = new THREE.Vector3(0.45, 1.25, 0.1)
    if (this.blocking.ranged) { this.hit.copy(aim); return }
    const clip = attackClip(this.spec.attackId, this.spec.weapon)
    // Captured motion can connect anywhere in its clip; the hand-keyed ones strike between keys 1 and 2.
    const from = real ? 0.2 : clip.keys[1]?.t ?? 0.3, to = real ? 0.8 : clip.keys[2]?.t ?? 0.6
    const at = new THREE.Vector3()
    let best = to, bestGap = Infinity
    this.attacker.root.position.x = 0
    for (let i = 0; i <= 30; i++) {
      const p = from + (to - from) * (i / 30)
      this.attacker.attack(p)
      this.attacker.root.updateMatrixWorld(true)
      this.attacker.tip.getWorldPosition(at)
      // Near chest height, well extended, and (captured swings arc sideways) not far off line.
      const gap = Math.abs(at.y - aim.y) - at.x * (real ? 0.6 : 0.15) + (real ? Math.abs(at.z) * 0.3 : 0)
      if (gap < bestGap) { bestGap = gap; best = p; this.hit.copy(at) }
    }
    this.blocking.impactAt = best
    this.endX = Math.max(real ? -2.4 : -1.7, Math.min(real ? -0.05 : -0.35, aim.x - this.hit.x))
    this.hit.x += this.endX
    if (real) { this.endZ = aim.z - this.hit.z; this.hit.z = aim.z }
  }

  get duration() { return SHOT_MS[this.kind] }

  /** Pose everything for real time `t` (ms). Pure function of t, so scrubbing and replay are exact. */
  renderState(t: number): Frame {
    const f = shotFrame(this.kind, t, this.blocking, this.spec.angle)
    const startX = this.blocking.ranged ? -3.2 : -3.0
    this.attacker.root.position.x = startX + (this.endX - startX) * f.approach
    this.attacker.root.position.z = this.endZ * f.approach
    if (f.attack > 0) this.attacker.attack(f.attack)
    else if (f.approach < 1) this.attacker.walk(f.approach)
    else this.attacker.idle(f.world)
    if (this.kind === 'standoff') { // both advance, both stop
      this.victim.root.position.x = 3 + (0.75 - 3) * f.approach
      if (f.approach < 1) this.victim.walk(f.approach)
      else this.victim.idle(f.world + 700)
    } else if (this.kind === 'yield') this.victim.kneel(f.death)
    else if (f.death <= 0) this.victim.cower(f.world)
    else this.victim.die(f.death, f.world)
    this.effects(f)
    this.atmosphere(f)
    const aspect = this.camera.aspect
    const pull = Math.max(1, Math.pow(1.35 / aspect, 0.75)) // portrait phones: step back so both fit
    const look = new THREE.Vector3(...f.cam.look)
    if (aspect < 1) look.x += (0.1 - look.x) * Math.min(1, (1 - aspect) * 1.8) // tall screens: aim between the two
    // Ranged: hold both ends of the shot in frame until the orbit takes over.
    const wide = !this.blocking.ranged ? 0 : this.kind !== 'finish' || t < BEATS.freeze[0] ? 1 : Math.max(0, 1 - (t - BEATS.freeze[0]) / 900)
    look.x -= 0.9 * wide
    this.camera.position.set(...f.cam.pos).sub(look).multiplyScalar(pull * (1 + 0.3 * wide)).add(look)
    if (f.impact >= 0 && f.impact < 260 && !f.frozen) this.camera.position.y += Math.sin(f.impact * 0.11) * 0.06 * (1 - f.impact / 260) // shake
    this.camera.lookAt(look)
    return f
  }

  private effects(f: Frame) {
    const e = this.embers.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < EMBERS; i++) {
      const rise = (rand(i, 1) * 3.4 + f.world * 0.00022 * (0.4 + rand(i, 2))) % 3.4
      e.setXYZ(i, (rand(i, 3) - 0.5) * 9 + Math.sin(f.world / 900 + i) * 0.12, rise, (rand(i, 4) - 0.5) * 7)
    }
    e.needsUpdate = true

    // A missile is still in the air when time stops; blood waits until it arrives.
    const since = this.blocking.ranged ? f.impact - 110 : f.impact
    const age = since / 1000 + 0.17 // a touch of spread so the freeze catches a burst, not a blob
    const show = since >= 0 && this.spec.gore !== 'off'
    const up = new THREE.Vector3(0, 1, 0), vel = new THREE.Vector3()
    // Blunt blows throw a wide, slower spray; a bullet punches a tight, fast one out the back.
    const spray = this.spec.firearm ? { spread: 1.1, speed: 1.5 } : this.spec.weapon === 'blunt' ? { spread: 3.4, speed: 0.7 } : { spread: 2.2, speed: 1 }
    for (let i = 0; i < DROPS; i++) {
      const a = (rand(i, 5) - 0.35) * spray.spread, speed = (0.9 + rand(i, 6) * 3.4) * spray.speed
      const vx = Math.cos(a) * speed * (0.4 + rand(i, 7)), vy = Math.sin(a) * speed + 0.6 * rand(i, 8), vz = (rand(i, 9) - 0.5) * 2.4
      const lands = (vy + Math.sqrt(vy * vy + 4 * 2.6 * (this.hit.y - 0.02))) / (2 * 2.6)
      const t = Math.min(age, lands), size = show ? 0.3 + rand(i, 10) * 0.9 : 0
      this.dummy.position.set(this.hit.x + vx * t, Math.max(0.02, this.hit.y + vy * t - 2.6 * t * t), this.hit.z + vz * t)
      this.dummy.quaternion.setFromUnitVectors(up, vel.set(vx, vy - 5.2 * t, vz).normalize())
      const airborne = age < lands ? size : 0
      this.dummy.scale.set(airborne * 0.6, airborne * (1 + speed * 0.35), airborne * 0.6)
      this.dummy.updateMatrix()
      this.drops.setMatrixAt(i, this.dummy.matrix)
      const stain = age >= lands ? size * (1 + Math.min(1, (age - lands) * 2)) : 0
      this.dummy.position.set(this.hit.x + vx * lands, 0.012 + i * 0.00002, this.hit.z + vz * lands)
      this.dummy.rotation.set(-Math.PI / 2, 0, rand(i, 21) * Math.PI)
      this.dummy.scale.set(stain * (1 + rand(i, 22)), stain, 1)
      this.dummy.updateMatrix()
      this.splats.setMatrixAt(i, this.dummy.matrix)
    }
    this.splats.instanceMatrix.needsUpdate = true
    this.drops.instanceMatrix.needsUpdate = true

    if (this.arrow) {
      // Loosed during the snap; hangs a hand's breadth from the king through the freeze; lands on release.
      const flying = f.attack >= this.blocking.impactAt * 0.8
      const u = f.impact < 0 ? Math.max(0, Math.min(1, (f.attack - this.blocking.impactAt * 0.8) / (this.blocking.impactAt * 0.2))) * 0.82 : Math.min(1, 0.82 + f.impact / 600)
      this.arrow.visible = flying && f.death < 0.12 // gone once the king goes down
      const from = this.spec.firearm ? this.muzzle : new THREE.Vector3(-1.5, 1.2, 0.16)
      const to = new THREE.Vector3(this.hit.x - (this.spec.firearm ? 0.12 : 0.25), this.spec.firearm ? this.hit.y : 1.2, this.spec.firearm ? this.hit.z : 0)
      this.arrow.position.lerpVectors(from, to, u)
      if (this.spec.firearm) this.arrow.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), to.clone().sub(from).normalize())
    }
  }

  dispose() {
    this.attacker.dispose(); this.victim.dispose(); disposeFighterMaterials()
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
        o.geometry.dispose()
        for (const m of [o.material].flat()) { (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose() }
      }
    })
  }
}

/** When the phone should thump during a shot, matching the sound cues in scoreShot. */
function buzzes(shot: CineScene): [ms: number, kind: Buzz][] {
  const { spec, kind } = shot
  const ranged = spec.weapon === 'ranged'
  const blow: Buzz = spec.firearm ? 'gun' : ranged ? 'arrow' : spec.weapon as Buzz
  switch (kind) {
    case 'advance': return [[0, 'step'], [520, 'step']]
    case 'check': return [[0, 'step'], [620, 'step']]
    case 'promote': return [[900, 'blade']]
    case 'yield': return [[3900, 'fall']]
    case 'standoff': return [0, 1, 2, 3, 4].map((i): [number, Buzz] => [300 + i * 950, 'step'])
    case 'strike': return [...(spec.firearm ? [[1350, 'gun'] as [number, Buzz]] : []), [ranged ? 1960 : 1500, blow], [2500, 'fall']]
    default: return [
      ...(spec.firearm ? [[BEATS.snap[0] + 40, 'gun'] as [number, Buzz]] : []),
      [ranged ? BEATS.follow[0] + 60 : BEATS.freeze[0], blow],
      ...(ranged ? [] : [[BEATS.follow[0], blow] as [number, Buzz]]),
      [BEATS.fall[0] + 1500, 'fall'],
    ]
  }
}

/** The whole soundtrack is rendered once, ahead of playback, so nothing is synthesised live during the scene. */
async function renderSound(shots: CineScene[]): Promise<AudioBuffer> {
  const sr = 32000
  const total = shots.reduce((n, sh) => n + sh.duration, 0)
  const ac = new OfflineAudioContext(1, Math.ceil(sr * (total / 1000 + 1)), sr)
  const chain = buildChain(ac)
  let offset = 0
  for (const shot of shots) {
    scoreShot(ac, chain.input, shot, offset)
    offset += shot.duration
  }
  return ac.startRendering()
}

function scoreShot(ac: OfflineAudioContext, out: AudioNode, shot: CineScene, offset: number) {
  const { spec, impactAt, kind: shotKind } = shot
  const s = (ms: number) => (offset + ms) / 1000
  const at = (id: string, ms: number, pitch = 1) => RECIPES[id]?.(makeCtx(ac, out, { t0: s(ms), p: pitch, seed: 11 }))
  const hit = (fn: (c: Ctx) => void, ms: number, pitch = 1) => fn(makeCtx(ac, out, { t0: s(ms), p: pitch, seed: 23 }))
  const tone = (f0: number, f1: number, from: number, to: number, gain: number) => {
    const o = ac.createOscillator(), g = ac.createGain()
    o.frequency.setValueAtTime(f0, s(from)); o.frequency.exponentialRampToValueAtTime(f1, s(to))
    g.gain.setValueAtTime(0.0001, s(from)); g.gain.linearRampToValueAtTime(gain, s(from) + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, s(to))
    o.connect(g); g.connect(out); o.start(s(from)); o.stop(s(to) + 0.05)
  }
  const drum = (ms: number, gain = 0.6) => tone(95, 42, ms, ms + 420, gain)
  const wet = spec.gore !== 'off'
  const ranged = spec.weapon === 'ranged'
  const kind: ImpactKind = spec.firearm ? 'gun' : ranged ? 'arrow' : spec.weapon as ImpactKind

  if (shotKind === 'advance') { drum(0); drum(520, 0.5); return }
  if (shotKind === 'check') { drum(0); drum(620); tone(70, 210, 700, 1800, 0.25); tone(880, 860, 1600, 1980, 0.05); return }
  if (shotKind === 'promote') { drum(0); for (const [i, f] of [262, 330, 392, 523].entries()) tone(f, f * 1.01, 700 + i * 140, 1950, 0.12); return }
  if (shotKind === 'yield') { tone(55, 50, 0, 6800, 0.3); for (const t of [200, 850, 1500]) drum(t, 0.4); hit((c) => bodyFall(c, false), 3900, 0.8); return }
  if (shotKind === 'standoff') { tone(55, 55, 0, 6800, 0.25); for (let t = 300; t < 6400; t += 950) { drum(t, 0.45); drum(t + 190, 0.3) } return }

  if (shotKind === 'strike') {
    drum(0)
    if (ranged) hit(spec.firearm ? gunshot : bowRelease, 1350)
    else at(`atk:${spec.attackId}`, 1300)
    hit((c) => impactSound(c, kind, wet), ranged ? 1960 : 1500)
    at(`death:${spec.deathId}`, 2000, 0.9)
    hit((c) => bodyFall(c, wet), 2500)
    return
  }

  for (const t of [0, 620, 1240]) drum(t) // footfalls / drum
  tone(60, 240, BEATS.windup[0], BEATS.freeze[0], 0.25) // riser into the blow
  if (ranged) hit(spec.firearm ? gunshot : bowRelease, BEATS.snap[0] + 40)
  else at(`atk:${spec.attackId}`, BEATS.freeze[0] - (impactAt > 0 ? 200 : 0))
  // Melee lands as time stops; a missile arrives when it starts again.
  hit((c) => impactSound(c, kind, wet), ranged ? BEATS.follow[0] + 60 : BEATS.freeze[0])
  tone(52, 44, BEATS.freeze[0] + 120, BEATS.freeze[1], 0.45) // the world holds its breath
  tone(880, 870, BEATS.freeze[0] + 120, BEATS.freeze[1], 0.035)
  if (!ranged) hit((c) => impactSound(c, kind, wet), BEATS.follow[0], 0.7) // and again, deeper, as it follows through
  at(`death:${spec.deathId}`, BEATS.follow[0] + 140, 0.8)
  hit((c) => bodyFall(c, wet), BEATS.fall[0] + 1500)
}

function el(tag: string, cls: string, parent: HTMLElement, text = '') {
  const e = document.createElement(tag); e.className = cls; e.textContent = text; parent.appendChild(e)
  return e
}

/** Show the shots full screen, back to back; resolves when the viewer continues (or skips). */
export async function playCinematic(specs: CineSpec[], audio?: AudioContext): Promise<CineStats> {
  const root = el('div', 'cine', document.body)
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Finishing scene')
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
  renderer.domElement.className = 'cine-canvas'
  root.appendChild(renderer.domElement)
  el('div', 'cine-vignette', root)
  const flash = el('div', 'cine-flash', root)
  const dip = el('div', 'cine-dip', root)
  const caption = el('div', 'cine-caption', root)
  const card = el('div', 'cine-card', root)
  const cardTitle = el('b', '', card), cardLine = el('i', '', card)
  const stat = el('div', 'cine-stats', root)
  const actions = el('div', 'cine-actions', root)
  const again = el('button', '', actions, 'Watch again')
  const done = el('button', '', actions, 'Skip')

  const humans = await loadHumans().catch((e) => { console.warn('[cine] realistic bodies unavailable, using block figures', e); return undefined })
  const shots = specs.map((spec) => new CineScene(spec, humans))
  const total = shots.reduce((n, sh) => n + sh.duration, 0)
  const fit = () => {
    renderer.setSize(root.clientWidth, root.clientHeight, false)
    for (const sh of shots) {
      sh.camera.aspect = root.clientWidth / Math.max(1, root.clientHeight)
      sh.camera.updateProjectionMatrix()
    }
  }
  fit()
  window.addEventListener('resize', fit)
  // Warm up: compile shaders and render the soundtrack before the clock starts, so neither hitches.
  for (const sh of shots) { sh.renderState(0); renderer.compile(sh.scene, sh.camera) }
  const volume = specs[0]!.volume
  const sound = audio && volume > 0 ? await renderSound(shots).catch(() => undefined) : undefined

  let source: AudioBufferSourceNode | undefined
  const playSound = () => {
    source?.stop()
    if (!sound || !audio) return
    void audio.resume()
    const g = audio.createGain(); g.gain.value = volume; g.connect(audio.destination)
    source = audio.createBufferSource(); source.buffer = sound; source.connect(g); source.start()
  }

  const thumps: [number, Buzz][] = []
  let offset = 0
  for (const sh of shots) {
    for (const [ms, kind] of buzzes(sh)) thumps.push([offset + ms, kind])
    offset += sh.duration
  }
  let thumped = 0
  let start = 0, last = 0, raf = 0, finished = false
  const gaps: number[] = []
  const stats = (): CineStats => {
    const s = [...gaps].sort((a, b) => a - b)
    const r = (x = 0) => Math.round(x * 10) / 10
    return { frames: s.length, avg: r(s.reduce((a, b) => a + b, 0) / (s.length || 1)), p95: r(s[Math.floor(s.length * 0.95)]), worst: r(s[s.length - 1]), slow: s.filter((g) => g > 34).length }
  }
  const draw = (time: number) => {
    let index = 0, t = time
    while (index < shots.length - 1 && t >= shots[index]!.duration) t -= shots[index++]!.duration
    const shot = shots[index]!, spec = specs[index]!
    const f = shot.renderState(t)
    renderer.render(shot.scene, shot.camera)
    const freezeAt = shot.kind === 'finish' ? BEATS.freeze[0] : 1500
    flash.style.opacity = String(f.impact >= 0 && f.impact < 120 && !f.frozen ? 0.6 * (1 - f.impact / 120) : f.frozen && t - freezeAt < 160 ? 0.7 * (1 - (t - freezeAt) / 160) : shot.kind === 'promote' && t > 900 && t < 1300 ? 0.8 * (1 - (t - 900) / 400) : 0)
    // Dip to black across each cut.
    dip.style.opacity = String(shots.length > 1 ? Math.max(index > 0 ? 1 - t / 160 : 0, index < shots.length - 1 ? 1 - (shot.duration - t) / 160 : 0, 0) : 0)
    root.classList.toggle('frozen', f.frozen)
    caption.textContent = spec.caption ?? ''
    cardTitle.textContent = spec.title; cardLine.textContent = spec.line
    card.classList.toggle('on', f.title && spec.title !== '')
  }
  const loop = (now: number) => {
    if (!start) start = now
    else gaps.push(now - last)
    last = now
    const t = now - start
    draw(Math.min(t, total))
    while (thumped < thumps.length && t >= thumps[thumped]![0]) buzz(thumps[thumped++]![1])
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
  if (import.meta.env.DEV) (window as unknown as { __cine?: unknown }).__cine = { shots, scene: shots[shots.length - 1], draw, total, finished: () => finished, hold: () => cancelAnimationFrame(raf) }
  run()

  return new Promise((resolve) => {
    const close = () => {
      cancelAnimationFrame(raf)
      source?.stop()
      navigator.vibrate?.(0)
      window.removeEventListener('resize', fit)
      window.removeEventListener('keydown', key)
      for (const sh of shots) sh.dispose(); renderer.dispose(); renderer.forceContextLoss()
      root.remove()
      resolve(stats())
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', key)
    again.addEventListener('click', run)
    done.addEventListener('click', close)
  })
}
