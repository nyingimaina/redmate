// Plays the director's timeline with Three.js in a full-screen overlay. Loaded lazily, only when a
// game ends (or from the preview button), so the 2D game never pays for it.
import * as THREE from 'three'
import { makeCtx, buildChain } from '../audio/engine'
import { RECIPES } from '../audio/recipes'
import { attackClip, deathClip, REST, sampleClip } from '../rig/clips'
import type { Appearance, JointValues } from '../rig/types'
import type { WeaponClass } from '../core/types'
import { BEATS, DURATION, frameAt, type Blocking, type Frame } from './director'
import { disposeFighterMaterials, Fighter } from './fighter'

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
}
export interface CineStats { frames: number; avg: number; p95: number; worst: number; slow: number }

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
  private attacker: Fighter
  private victim: Fighter
  private drops: THREE.InstancedMesh
  private embers: THREE.Points
  private arrow?: THREE.Group
  private hit = new THREE.Vector3(0.45, 1.25, 0.1)
  private endX = -2.1 // where the attacker stops (ranged: stays back)
  private readonly blocking: Blocking
  private dummy = new THREE.Object3D()

  constructor(readonly spec: CineSpec) {
    const ranged = spec.weapon === 'ranged'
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

    this.attacker = new Fighter(spec.attacker)
    this.victim = new Fighter(spec.victim)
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

    this.solveContact()

    if (ranged) {
      this.arrow = new THREE.Group()
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.7, 5), new THREE.MeshLambertMaterial({ color: 0xc9a66b })); shaft.rotation.z = -Math.PI / 2
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 6), new THREE.MeshLambertMaterial({ color: 0xe6e9ee, emissive: 0x555555 })); head.rotation.z = -Math.PI / 2; head.position.x = 0.4
      this.arrow.add(shaft, head)
      s.add(this.arrow)
    }
  }

  get impactAt() { return this.blocking.impactAt }

  /**
   * Make the blow actually land, whatever the weapon and clip: freeze on the frame of the swing where
   * the weapon tip is nearest the king's chest, then stand the attacker so the tip is exactly on it.
   */
  private solveContact() {
    const aim = new THREE.Vector3(0.45, 1.25, 0.1)
    if (this.blocking.ranged) { this.hit.copy(aim); return }
    const clip = attackClip(this.spec.attackId, this.spec.weapon)
    const from = clip.keys[1]?.t ?? 0.3, to = clip.keys[2]?.t ?? 0.6
    const at = new THREE.Vector3()
    let best = to, bestGap = Infinity
    this.attacker.root.position.x = 0
    for (let i = 0; i <= 20; i++) {
      const p = from + (to - from) * (i / 20)
      this.attacker.pose(sampleClip(clip, p))
      this.attacker.root.updateMatrixWorld(true)
      this.attacker.tip.getWorldPosition(at)
      const gap = Math.abs(at.y - aim.y) - at.x * 0.15 // near chest height, well extended
      if (gap < bestGap) { bestGap = gap; best = p; this.hit.copy(at) }
    }
    this.blocking.impactAt = best
    this.endX = Math.max(-1.7, Math.min(-0.35, aim.x - this.hit.x))
    this.hit.x += this.endX
  }

  /** Pose everything for real time `t` (ms). Pure function of t, so scrubbing and replay are exact. */
  renderState(t: number): Frame {
    const f = frameAt(t, this.blocking)
    const startX = this.blocking.ranged ? -3.2 : -3.0
    this.attacker.root.position.x = startX + (this.endX - startX) * f.approach
    const stride = f.approach * 11
    const walk: JointValues = { ...REST, legF: 0.5 * Math.sin(stride), legB: -0.5 * Math.sin(stride), armB: 0.3 * Math.sin(stride), armF: 0.25, torso: 0.08, hop: Math.abs(Math.sin(stride)) * 2 }
    const breathe = Math.sin(f.world / 420)
    this.attacker.pose(f.attack > 0 ? sampleClip(attackClip(this.spec.attackId, this.spec.weapon), f.attack) : f.approach < 1 ? walk : { ...REST, hop: breathe * 0.4 })
    const cower: JointValues = { ...REST, armF: -0.15, armB: 0.9, torso: -0.14, head: -0.1 + breathe * 0.03 }
    if (f.death <= 0) this.victim.pose(cower)
    else {
      const d = sampleClip(deathClip(this.spec.deathId), f.death)
      const mixIn = Math.min(1, f.death * 6)
      for (const k of Object.keys(d) as (keyof JointValues)[]) d[k] = cower[k] * (1 - mixIn) + d[k] * mixIn
      const flat = 1 - Math.max(0, (f.death - 0.5) * 2) // unbend as he lands, so he ends flat rather than sitting up
      d.torso *= flat; d.head *= flat
      this.victim.pose(d)
    }
    this.victim.fall(Math.pow(Math.max(0, (f.death - 0.25) / 0.75), 2))
    this.effects(f)
    const aspect = this.camera.aspect
    const pull = Math.max(1, Math.pow(1.35 / aspect, 0.75)) // portrait phones: step back so both fit
    const look = new THREE.Vector3(...f.cam.look)
    if (aspect < 1) look.x += (0.1 - look.x) * Math.min(1, (1 - aspect) * 1.8) // tall screens: aim between the two
    this.camera.position.set(...f.cam.pos).sub(look).multiplyScalar(pull).add(look)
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

    const age = f.impact / 1000 + 0.17 // a touch of spread so the freeze catches a burst, not a blob
    const show = f.impact >= 0 && this.spec.gore !== 'off'
    for (let i = 0; i < DROPS; i++) {
      const a = (rand(i, 5) - 0.35) * 2.2, speed = 0.9 + rand(i, 6) * 3.4
      const x = this.hit.x + Math.cos(a) * speed * age * (0.4 + rand(i, 7))
      const y = this.hit.y + Math.sin(a) * speed * age + 0.6 * rand(i, 8) * age - 2.6 * age * age
      const z = this.hit.z + (rand(i, 9) - 0.5) * 2.4 * age
      this.dummy.position.set(x, Math.max(0.02, y), z)
      this.dummy.scale.setScalar(show ? 0.3 + rand(i, 10) * 0.9 : 0)
      this.dummy.updateMatrix()
      this.drops.setMatrixAt(i, this.dummy.matrix)
    }
    this.drops.instanceMatrix.needsUpdate = true

    if (this.arrow) {
      // Loosed during the snap; hangs a hand's breadth from the king through the freeze; lands on release.
      const flying = f.attack >= this.blocking.impactAt * 0.8
      const u = f.impact < 0 ? Math.max(0, Math.min(1, (f.attack - this.blocking.impactAt * 0.8) / (this.blocking.impactAt * 0.2))) * 0.82 : Math.min(1, 0.82 + f.impact / 600)
      this.arrow.visible = flying
      this.arrow.position.set(-1.5 + (this.hit.x - 0.25 + 1.5) * u, 1.2, 0.16 * (1 - u))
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

/** The whole soundtrack is rendered once, ahead of playback, so nothing is synthesised live during the scene. */
async function renderSound(spec: CineSpec, impactAt: number): Promise<AudioBuffer> {
  const sr = 32000
  const ac = new OfflineAudioContext(1, Math.ceil(sr * (DURATION / 1000 + 1)), sr)
  const chain = buildChain(ac)
  const s = (ms: number) => ms / 1000
  const at = (id: string, ms: number, pitch = 1) => RECIPES[id]?.(makeCtx(ac, chain.input, { t0: s(ms), p: pitch, seed: 11 }))
  const tone = (f0: number, f1: number, from: number, to: number, gain: number) => {
    const o = ac.createOscillator(), g = ac.createGain()
    o.frequency.setValueAtTime(f0, s(from)); o.frequency.exponentialRampToValueAtTime(f1, s(to))
    g.gain.setValueAtTime(0.0001, s(from)); g.gain.linearRampToValueAtTime(gain, s(from) + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, s(to))
    o.connect(g); g.connect(chain.input); o.start(s(from)); o.stop(s(to) + 0.05)
  }
  for (const t of [0, 620, 1240]) tone(95, 42, t, t + 420, 0.6) // footfalls / drum
  tone(60, 240, BEATS.windup[0], BEATS.freeze[0], 0.25) // riser into the blow
  const lead = 200 * (impactAt > 0 ? 1 : 0) // recipes strike ~0.2 s after they start
  at(`atk:${spec.attackId}`, BEATS.freeze[0] - lead)
  tone(52, 44, BEATS.freeze[0] + 120, BEATS.freeze[1], 0.45) // the world holds its breath
  tone(880, 870, BEATS.freeze[0] + 120, BEATS.freeze[1], 0.035)
  at(`atk:${spec.attackId}`, BEATS.follow[0] - 120, 0.75)
  at(`death:${spec.deathId}`, BEATS.follow[0] + 60, 0.8)
  tone(120, 30, BEATS.fall[0] + 1500, BEATS.fall[0] + 2500, 0.9) // the body hits the floor
  return ac.startRendering()
}

function el(tag: string, cls: string, parent: HTMLElement, text = '') {
  const e = document.createElement(tag); e.className = cls; e.textContent = text; parent.appendChild(e)
  return e
}

/** Show the scene full screen; resolves when the viewer continues (or skips). */
export async function playCinematic(spec: CineSpec, audio?: AudioContext): Promise<CineStats> {
  const root = el('div', 'cine', document.body)
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Finishing scene')
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
  renderer.domElement.className = 'cine-canvas'
  root.appendChild(renderer.domElement)
  el('div', 'cine-vignette', root)
  const flash = el('div', 'cine-flash', root)
  const card = el('div', 'cine-card', root)
  el('b', '', card, spec.title); el('i', '', card, spec.line)
  const stat = el('div', 'cine-stats', root)
  const actions = el('div', 'cine-actions', root)
  const again = el('button', '', actions, 'Watch again')
  const done = el('button', '', actions, 'Skip')

  const scene = new CineScene(spec)
  const fit = () => {
    renderer.setSize(root.clientWidth, root.clientHeight, false)
    scene.camera.aspect = root.clientWidth / Math.max(1, root.clientHeight)
    scene.camera.updateProjectionMatrix()
  }
  fit()
  window.addEventListener('resize', fit)
  // Warm up: compile shaders and render the soundtrack before the clock starts, so neither hitches.
  scene.renderState(BEATS.freeze[0])
  renderer.compile(scene.scene, scene.camera)
  const sound = audio && spec.volume > 0 ? await renderSound(spec, scene.impactAt).catch(() => undefined) : undefined

  let source: AudioBufferSourceNode | undefined
  const playSound = () => {
    source?.stop()
    if (!sound || !audio) return
    void audio.resume()
    const g = audio.createGain(); g.gain.value = spec.volume; g.connect(audio.destination)
    source = audio.createBufferSource(); source.buffer = sound; source.connect(g); source.start()
  }

  let start = 0, last = 0, raf = 0, finished = false
  const gaps: number[] = []
  const stats = (): CineStats => {
    const s = [...gaps].sort((a, b) => a - b)
    const r = (x = 0) => Math.round(x * 10) / 10
    return { frames: s.length, avg: r(s.reduce((a, b) => a + b, 0) / (s.length || 1)), p95: r(s[Math.floor(s.length * 0.95)]), worst: r(s[s.length - 1]), slow: s.filter((g) => g > 34).length }
  }
  const draw = (t: number) => {
    const f = scene.renderState(t)
    renderer.render(scene.scene, scene.camera)
    flash.style.opacity = String(f.impact >= 0 && f.impact < 120 && !f.frozen ? 0.6 * (1 - f.impact / 120) : f.frozen && t - BEATS.freeze[0] < 160 ? 0.7 * (1 - (t - BEATS.freeze[0]) / 160) : 0)
    root.classList.toggle('frozen', f.frozen)
    card.classList.toggle('on', f.title)
  }
  const loop = (now: number) => {
    if (!start) start = now
    else gaps.push(now - last)
    last = now
    const t = now - start
    draw(Math.min(t, DURATION))
    if (t < DURATION) { raf = requestAnimationFrame(loop); return }
    finished = true
    const s = stats()
    console.log(`[cine] frames=${s.frames} avg=${s.avg}ms p95=${s.p95}ms worst=${s.worst}ms over34ms=${s.slow} size=${renderer.domElement.width}x${renderer.domElement.height}`)
    stat.textContent = `${s.frames} frames · avg ${s.avg} ms · 95% under ${s.p95} ms · worst ${s.worst} ms`
    root.classList.add('ended')
    done.textContent = 'Continue'
  }
  const run = () => {
    cancelAnimationFrame(raf)
    start = 0; finished = false; gaps.length = 0
    root.classList.remove('ended'); done.textContent = 'Skip'; stat.textContent = ''
    playSound()
    raf = requestAnimationFrame(loop)
  }
  if (import.meta.env.DEV) (window as unknown as { __cine?: unknown }).__cine = { scene, draw, finished: () => finished, hold: () => cancelAnimationFrame(raf) }
  run()

  return new Promise((resolve) => {
    const close = () => {
      cancelAnimationFrame(raf)
      source?.stop()
      window.removeEventListener('resize', fit)
      window.removeEventListener('keydown', key)
      scene.dispose(); renderer.dispose(); renderer.forceContextLoss()
      root.remove()
      resolve(stats())
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', key)
    again.addEventListener('click', run)
    done.addEventListener('click', close)
  })
}
