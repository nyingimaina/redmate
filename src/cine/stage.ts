// The ending, played by the pieces on the player's own board: the camera comes down, the piece that
// gave mate strikes, and the king falls. Every moment is a pure function of time, so it can be
// replayed, skipped and filmed.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Color, PieceType, Square } from '../core/types'
import { boardColors } from '../ui/theme'
import { buzz } from '../ui/haptics'
import { HEIGHT, PROFILE, RADIUS, carve, heartwood, points, turn, wood } from './pieces'
import { cues, duration, realAt, timing, tipped, tossed, worldAt, type Scene } from './script'
import { renderSound } from './sound'
import { canRecord, give, record } from './clip'

export interface FilmOptions {
  scene: Scene
  /** The side nearest the viewer on screen. */
  orientation: Color
  /** 0 = silent. */
  volume: number
  stats?: { headline: string; rows: [string, string][] }
}

const FOV = 40
const UP = new THREE.Vector3(0, 1, 0)
const smooth = (u: number) => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x) }
const span = (t: number, a: number, b: number) => smooth((t - a) / (b - a))
const rand = (i: number, salt: number) => { const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return x - Math.floor(x) }
const onBoard = (x: number, z: number) => Math.abs(x) <= 4.05 && Math.abs(z) <= 4.05
const place = (sq: Square) => new THREE.Vector3(sq.charCodeAt(0) - 97 - 3.5, 0, 4.5 - Number(sq[1]))
/** The turn that tips the top of a standing thing towards `dir`. */
const tilt = (dir: THREE.Vector3, angle: number) => new THREE.Quaternion().setFromAxisAngle(UP.clone().cross(dir).normalize(), angle)

interface Man { obj: THREE.Group; home: THREE.Vector3; type: PieceType; color: Color; mat: THREE.MeshPhysicalMaterial }
/** A part that comes off: thrown from where it was, spinning, until it lies still. */
interface Shard { obj: THREE.Object3D; from: THREE.Vector3; vel: THREE.Vector3; spin: THREE.Vector3; rest: number; at: number; lie?: THREE.Quaternion }
/** A bystander knocked over. */
interface Knock { man: Man; at: number; dir: THREE.Vector3; push: number }

/** Stand a piece at `foot`, tipped `angle` towards `dir` about the edge of its base. */
function topple(obj: THREE.Object3D, foot: THREE.Vector3, dir: THREE.Vector3, angle: number, radius: number) {
  const pivot = foot.clone().addScaledVector(dir, radius * 0.9)
  const q = tilt(dir, angle)
  obj.quaternion.copy(q)
  obj.position.copy(foot).sub(pivot).applyQuaternion(q).add(pivot)
}

/** Fall over, and go on over the edge of the board if most of it is past it. */
function fall(obj: THREE.Object3D, foot: THREE.Vector3, dir: THREE.Vector3, s: number, push: number, type: PieceType) {
  topple(obj, foot, dir, tipped(s, push), RADIUS[type])
  const top = foot.clone().addScaledVector(dir, HEIGHT[type] * 0.75)
  if (onBoard(top.x, top.z)) return
  let edge = 0
  while (edge < s && tipped(edge, push) < 1.2) edge += 0.04
  const gone = s - edge
  if (gone > 0) { obj.position.addScaledVector(dir, gone * 1.1); obj.position.y -= 4.5 * gone * gone }
}

export class Film {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80)
  private men: Man[] = []
  private king: Man
  private attacker?: Man
  private shards: Shard[] = []
  private knocks: Knock[] = []
  private chips: THREE.InstancedMesh
  private dummy = new THREE.Object3D()
  private dir = new THREE.Vector3(1, 0, 0)
  private side = new THREE.Vector3(0, 0, 1)
  private shapes = new Map<string, THREE.BufferGeometry>()
  private kingFoot: THREE.Vector3
  private loser: Color

  constructor(readonly spec: Scene, private orientation: Color, background: THREE.Color) {
    this.scene.background = background
    this.scene.add(new THREE.HemisphereLight(0xfff6e8, 0x3a2a22, 0.7))
    const key = new THREE.DirectionalLight(0xffedd6, 2.3)
    key.position.set(-4, 8, 4)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.radius = 4
    key.shadow.bias = -0.0004
    Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 24 })
    const rim = new THREE.DirectionalLight(0xbcd0ff, 1.4)
    rim.position.set(5, 3, -5)
    this.scene.add(key, rim)
    this.board()

    for (const [square, p] of Object.entries(spec.board)) {
      const mat = wood(p.color)
      mat.transparent = true
      const obj = carve(p.type, p.color, this.shapes, mat)
      const home = place(square as Square)
      obj.position.copy(home)
      this.scene.add(obj)
      this.men.push({ obj, home, type: p.type, color: p.color, mat })
    }
    const at = (sq: Square) => this.men.find((m) => m.home.equals(place(sq)))!
    this.king = at(spec.king)
    this.attacker = spec.attacker ? at(spec.attacker) : undefined
    this.loser = this.king.color
    this.kingFoot = this.king.home
    if (this.attacker) this.dir.copy(this.kingFoot).sub(this.attacker.home).setY(0).normalize()
    else this.dir.set(1, 0, 0).multiplyScalar(this.kingFoot.x > 0 ? -1 : 1) // falls towards the middle
    this.side.crossVectors(UP, this.dir).normalize()

    this.chips = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.05).scale(0.7, 1.5, 0.5), heartwood(this.loser), 48)
    this.chips.castShadow = true
    this.chips.frustumCulled = false
    this.scene.add(this.chips)
    this.break_()
  }

  private board() {
    const { light, dark, frame } = boardColors()
    const tile = new THREE.BoxGeometry(1, 0.16, 1)
    const mats = [light, dark].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.55 }))
    for (let i = 0; i < 64; i++) {
      const file = i % 8, rank = Math.floor(i / 8)
      const m = new THREE.Mesh(tile, mats[(file + rank) % 2 ? 0 : 1])
      m.position.set(file - 3.5, -0.08, 3.5 - rank)
      m.receiveShadow = true
      this.scene.add(m)
    }
    const rim = new THREE.Mesh(new THREE.BoxGeometry(8.36, 0.22, 8.36), new THREE.MeshStandardMaterial({ color: frame, roughness: 0.5 }))
    rim.position.y = -0.13
    rim.receiveShadow = true
    this.scene.add(rim)
  }

  /** What the king comes apart into, decided by who struck him. */
  private break_() {
    const { style } = this.spec, { hit } = timing(style)
    const color = this.loser, skin = wood(color), pale = heartwood(color), foot = this.kingFoot
    const part = (meshes: THREE.Mesh[], from: THREE.Vector3, vel: THREE.Vector3, spin: THREE.Vector3, rest: number, at = hit, lie?: THREE.Quaternion) => {
      const obj = new THREE.Group()
      for (const m of meshes) { m.castShadow = m.receiveShadow = true; obj.add(m) }
      obj.visible = false
      this.scene.add(obj)
      this.shards.push({ obj, from, vel, spin, rest, at, lie })
    }
    const at = (x: number, y: number, z: number) => foot.clone().add(new THREE.Vector3(x, y, z))

    if (style === 'knight' || style === 'pawn') { // split down the middle, the halves falling apart
      const profile = PROFILE.k
      const face = new THREE.Shape(points([...profile, ...profile.slice(1, -1).reverse().map(([r, y]) => [-r, y] as [number, number])]))
      const cut = this.dir.clone() // the split opens to either side of the blow
      const when = style === 'pawn' ? hit + 900 : hit
      const base = style === 'pawn' ? at(0, 0, 0).addScaledVector(this.dir, 0.95) : foot.clone()
      for (const s of [1, -1]) {
        // Left and right as the camera sees it, so neither half hides the other. The pawn's king lies
        // along the line of the blow already, so his halves open across it.
        const out = (style === 'pawn' ? this.side : this.dir).clone().multiplyScalar(s)
        const shell = new THREE.Mesh(turn(profile, 24, 0, Math.PI), skin)
        shell.rotation.y = Math.atan2(out.x, out.z) - Math.PI / 2
        const flat = new THREE.Mesh(new THREE.ShapeGeometry(face), pale)
        flat.rotation.y = Math.atan2(out.x, out.z)
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.05), skin)
        post.position.set(out.x * 0.02, 1.09, out.z * 0.02)
        const lie = style === 'pawn' ? tilt(cut, 1.5) : undefined
        part([shell, flat, post], base.clone(), out.clone().multiplyScalar(1.2).addScaledVector(style === 'pawn' ? cut : this.side, 0.2), out, 0.02, when, lie)
      }
    } else if (style === 'bishop') { // cleaved: the top slides off the stump
      const h = 0.52
      const lower = PROFILE.k.filter(([, y]) => y <= 0.2).concat([[0.135, h], [0, h]])
      const upper: [number, number][] = [[0, h], [0.135, h], ...PROFILE.k.filter(([, y]) => y >= 0.63)]
      part([new THREE.Mesh(turn(lower), skin), new THREE.Mesh(new THREE.CircleGeometry(0.134, 32).rotateX(-Math.PI / 2).translate(0, h + 0.001, 0), pale)], foot.clone(), new THREE.Vector3(), new THREE.Vector3(), 0)
      const top = [
        new THREE.Mesh(turn(upper.map(([r, y]) => [r, y - h])), skin),
        new THREE.Mesh(new THREE.CircleGeometry(0.134, 32).rotateX(Math.PI / 2), pale),
        new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.22, 0.055).translate(0, 1.09 - h, 0), skin),
        new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.18).translate(0, 1.12 - h, 0), skin),
      ]
      part(top, at(0, h, 0), this.side.clone().multiplyScalar(1.5).addScaledVector(this.dir, 0.5).setY(0.6), this.dir.clone().multiplyScalar(5), 0.14)
    } else if (style === 'queen') { // shattered
      const bands: [number, number][][] = [
        PROFILE.k.slice(1, 5), PROFILE.k.slice(4, 7), [[0.17, 0.2], [0.14, 0.42], [0.115, 0.63]], PROFILE.k.slice(6, 11), PROFILE.k.slice(10, 15),
      ]
      let n = 0
      for (const band of bands) {
        const y = (band[0]![1] + band[band.length - 1]![1]) / 2
        for (let w = 0; w < 5; w++, n++) {
          const from = (w / 5) * Math.PI * 2 + n * 0.4
          const mid = from + Math.PI / 5
          const out = new THREE.Vector3(Math.sin(mid), 0, Math.cos(mid))
          const geo = turn(band, 5, from, (Math.PI * 2) / 5).translate(0, -y, 0)
          const vel = out.clone().multiplyScalar(0.6 + rand(n, 1) * 1.6).addScaledVector(this.dir, 0.5 + rand(n, 2) * 1.5).setY(0.6 + rand(n, 3) * 2.6)
          const spin = new THREE.Vector3(rand(n, 4) - 0.5, rand(n, 5) - 0.5, rand(n, 6) - 0.5).multiplyScalar(14)
          part([new THREE.Mesh(geo, skin)], at(0, y, 0), vel, spin, 0.06)
        }
      }
      part([new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.22, 0.055), skin), new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.18), skin)], at(0, 1.09, 0), this.dir.clone().setY(3.2), new THREE.Vector3(6, 2, 9), 0.04)
    }
    this.neighbours()
  }

  /** Who is near enough to the wreck to go over with it. */
  private neighbours() {
    const { style } = this.spec, { hit } = timing(style)
    if (style === 'draw' || style === 'yield') return
    const reach = style === 'queen' ? 1.5 : style === 'rook' ? 3.2 : 1.45
    for (const man of this.men) {
      if (man === this.king || man === this.attacker) continue
      const to = man.home.clone().sub(this.kingFoot)
      const far = to.length()
      if (far > reach) continue
      const along = to.dot(this.dir), off = Math.abs(to.dot(this.side))
      if (style === 'rook' && (along < 0 || off > 0.8)) continue
      if (style === 'pawn' && along < 0.3) continue
      this.knocks.push({ man, at: hit + far * (style === 'rook' ? 190 : 230), dir: to.normalize(), push: 2.4 / (0.6 + far * 0.5) })
    }
  }

  /** Where the camera stands once it has come down: side on to the blow, on the viewer's side. */
  private shot(w: number) {
    const home = this.attacker?.home ?? this.kingFoot
    const apart = home.distanceTo(this.kingFoot)
    const near = this.orientation === 'w' ? 1 : -1
    const side = this.side.clone()
    if (Math.abs(side.z) > 0.2 ? side.z * near < 0 : side.x * this.kingFoot.x > 0) side.negate()
    const { style } = this.spec, { hit, end, start } = timing(style)
    // Wide enough for the whole approach, then closing on the king once he is struck.
    const close = style === 'draw' || style === 'yield' ? 0 : span(w, hit - 150, hit + 650)
    const wide = home.clone().lerp(this.kingFoot, 0.5)
    wide.y = style === 'knight' ? 0.45 + 0.7 * span(w, start, start + 300) * (1 - close) : style === 'queen' ? 0.45 + 0.5 * span(w, start, start + 500) * (1 - close) : 0.45
    // After the blow, watch where the pieces go.
    const after = this.kingFoot.clone().addScaledVector(this.dir, style === 'rook' ? 0.9 * (1 - span(w, hit + 800, hit + 1700)) : style === 'pawn' ? 0.35 : 0.1).setY(0.4)
    const look = wide.lerp(after, close)
    const leap = style === 'knight' || style === 'queen' ? 1.2 : 0
    const back = (3 + leap * 0.8 + apart * 1.05) * (1 - close) + (style === 'rook' ? 4.8 : style === 'pawn' ? 4.4 : 3.8) * close
    const drift = span(w, 0, end) * 0.8
    const flat = side.clone().addScaledVector(this.dir, (-0.45 + drift * 0.5)).normalize()
    const pos = look.clone().addScaledVector(flat, back * 0.88).setY(look.y + back * 0.42)
    return { pos, look }
  }

  /** Draw the world at real time `t` (ms). */
  render(t: number) {
    const { style } = this.spec
    const { settled, start, hit } = timing(style)
    const w = worldAt(style, t)
    for (const m of this.men) { m.obj.position.copy(m.home); m.obj.quaternion.identity(); m.obj.visible = true; m.obj.scale.setScalar(1) }

    this.strike(w, start, hit)
    for (const k of this.knocks) if (w > k.at) fall(k.man.obj, k.man.home, k.dir, (w - k.at) / 1000, k.push, k.man.type)

    // The king.
    if (style === 'yield') {
      if (w > start) fall(this.king.obj, this.kingFoot, this.dir, (w - start) / 1000, 0.15, 'k')
    } else if (style !== 'draw') {
      // He knows: a small tremble while it comes.
      if (w > settled && w < hit) this.king.obj.quaternion.copy(tilt(this.side, Math.sin(w / 38) * 0.018 * span(w, settled, hit)))
      if (style === 'pawn' && w >= hit) {
        const s = (w - hit) / 1000
        if (s < 0.45) this.king.obj.quaternion.copy(tilt(this.dir, Math.sin(s * 14) * 0.09 * (0.4 + s))) // teetering
        else fall(this.king.obj, this.kingFoot, this.dir, s - 0.45, 0.25, 'k')
        this.king.obj.visible = w < hit + 900
      } else if (style === 'rook') {
        if (w >= hit) this.launch(this.king, (w - hit) / 1000)
      } else this.king.obj.visible = w < hit
    }

    for (const s of this.shards) {
      const age = (w - s.at) / 1000
      s.obj.visible = age >= 0
      if (age < 0) continue
      const flat = tossed(age, s.from.y, s.vel.y, s.rest)
      // Past the edge there is nothing to land on.
      const x = s.from.x + s.vel.x * flat.airtime, z = s.from.z + s.vel.z * flat.airtime
      const over = !onBoard(x, z)
      const y = over ? s.from.y + s.vel.y * age - 4.5 * age * age : flat.y
      const run = over ? age : flat.airtime
      s.obj.position.set(s.from.x + s.vel.x * run, y, s.from.z + s.vel.z * run)
      if (this.spec.style === 'knight' || this.spec.style === 'pawn') { // a half rocks over onto its side
        const angle = tipped(age, 1.4), slid = Math.min(age, 0.6)
        // Standing halves go over sideways; the pawn's king is already down, so his halves roll open.
        const roll = this.dir.clone().cross(s.spin.clone().negate()).y > 0 ? 1 : -1
        s.obj.quaternion.copy(s.lie ? new THREE.Quaternion().setFromAxisAngle(this.dir, roll * angle).multiply(s.lie) : tilt(s.spin, angle))
        // The outer edge of the base stays on the board as it goes over.
        s.obj.position.set(s.from.x + s.vel.x * slid, 0.02 + (s.lie ? 0.33 : 0.33 * Math.sin(angle)), s.from.z + s.vel.z * slid)
        // Past the edge of the board there is nothing to lie on.
        const gone = Math.max(0, age - 0.35)
        if (!onBoard(s.from.x + s.vel.x * 0.6, s.from.z + s.vel.z * 0.6)) { s.obj.position.y -= 4.5 * gone * gone; s.obj.position.addScaledVector(this.dir, gone * 0.3) }
      } else {
        s.obj.quaternion.setFromEuler(new THREE.Euler(s.spin.x * run, s.spin.y * run, s.spin.z * run))
        // The bishop's cut top ends on its side, not balanced on an edge.
        if (this.spec.style === 'bishop' && flat.down && !over) s.obj.quaternion.copy(tilt(this.side, Math.PI / 2))
      }
    }
    this.scatter(w)

    // Camera: from straight overhead, matching the flat board, down to the side of the blow.
    const u = span(t, 120, settled)
    const shot = this.shot(w)
    const top = new THREE.Vector3(0, 4 / Math.tan((FOV / 2) * (Math.PI / 180)), 0)
    const upright = new THREE.Vector3(0, 0, this.orientation === 'w' ? -1 : 1)
    const from = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(top, new THREE.Vector3(), upright))
    const to = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(shot.pos, shot.look, UP))
    this.camera.position.lerpVectors(top, shot.pos, u)
    this.camera.quaternion.slerpQuaternions(from, to, u)
    const since = w - hit
    if (style !== 'draw' && style !== 'yield' && since >= 0 && since < 90) this.camera.position.y += Math.sin(since * 0.35) * (style === 'pawn' ? 0.008 : 0.05) * (1 - since / 90)

    // Whatever stands between the lens and the king turns to glass.
    const eye = this.camera.position.clone().setY(0)
    const line = new THREE.Line3(eye, this.kingFoot.clone()), nearest = new THREE.Vector3()
    for (const m of this.men) {
      let clear = 1
      if (m !== this.king && m !== this.attacker) {
        line.closestPointToPoint(m.home, true, nearest)
        clear = nearest.distanceTo(m.home) < 0.65 && nearest.distanceTo(this.kingFoot) > 0.4 ? 1 - span(u, 0.35, 0.95) : 1 // all or nothing: half-faded pieces look like smudges
      }
      m.mat.opacity = clear
      if (clear <= 0.02) m.obj.visible = false // gone altogether, not a ghost
    }
  }

  /** The mating piece's move on the king. */
  private strike(w: number, start: number, hit: number) {
    const a = this.attacker
    if (!a) return
    const { style } = this.spec, foot = this.kingFoot, dir = this.dir
    const apart = a.home.distanceTo(foot)
    const beside = foot.clone().addScaledVector(dir, -(RADIUS[a.type] + 0.32))
    const s = w - start
    if (s < -200) return
    const u = Math.max(0, Math.min(1, s / (hit - start)))
    const after = w - hit
    if (style === 'knight') { // rears, leaps high, and comes down on him
      if (s < 0) { a.obj.quaternion.copy(tilt(dir, -0.22 * span(s, -200, 0))); return }
      const air = u * u * 0.35 + u * 0.65
      a.obj.position.lerpVectors(a.home, foot, air)
      a.obj.position.y = Math.sin(Math.PI * Math.min(1, air)) * 1.5 + (after < 0 ? 1.0 * air * air : 0)
      a.obj.quaternion.copy(tilt(dir, u < 1 ? -0.3 + u * 0.8 : 0))
      if (after >= 0) a.obj.position.copy(foot).setY(Math.max(0, 1.0 - after / 110) )
    } else if (style === 'rook') { // leans back, then rams
      if (u < 0.3) { a.obj.quaternion.copy(tilt(dir, -0.18 * smooth(u / 0.3))); return }
      const go = Math.pow((u - 0.3) / 0.7, 2.2)
      a.obj.position.lerpVectors(a.home, beside, go)
      a.obj.quaternion.copy(tilt(dir, after < 0 ? 0.1 * go : 0.1 * Math.exp(-after / 120) * Math.cos(after / 45)))
      if (after > 500) a.obj.position.lerpVectors(beside, foot, span(after, 700, 1700))
    } else if (style === 'bishop') { // glides the diagonal and cuts clean through
      const through = foot.clone().addScaledVector(dir, 0.75)
      const go = u < 1 ? Math.pow(u, 1.7) * (apart / (apart + 0.75)) : Math.min(1, apart / (apart + 0.75) + (after / 160) * (1 - apart / (apart + 0.75)))
      a.obj.position.lerpVectors(a.home, through, go)
      const lean = span(s, -200, 200) * (1 - span(after, 250, 800))
      a.obj.quaternion.copy(tilt(this.side, 0.55 * lean))
      // and stays beyond the stump it left
    } else if (style === 'queen') { // rises, turns, and drops like a hammer
      const rise = span(u, 0, 0.6), drop = Math.pow(Math.max(0, (u - 0.72) / 0.28), 2)
      a.obj.position.lerpVectors(a.home, foot, span(u, 0.1, 0.72))
      a.obj.position.y = 1.35 * rise * (1 - drop) + 0.15 * drop
      a.obj.rotation.y = smooth(u) * Math.PI * 4
      if (after >= 0) a.obj.position.copy(foot).setY(Math.max(0, 0.15 - after / 500))
    } else if (style === 'pawn') { // two small hops, a pause, a tap
      const way = a.home.clone().lerp(beside, 1)
      const first = span(s, 100, 320), second = span(s, 650, 870), tap = span(s, 1360, 1500)
      a.obj.position.lerpVectors(a.home, way, (first + second) * 0.46 + tap * 0.14)
      a.obj.position.y = Math.sin(Math.PI * first) * 0.2 + Math.sin(Math.PI * second) * 0.2
      if (after >= 0) a.obj.position.lerpVectors(beside.clone().addScaledVector(dir, 0.08), beside, span(after, 0, 250))
    }
  }

  /** Rammed: the king flies, tumbling, and comes to rest or goes off the edge. */
  private launch(king: Man, s: number) {
    const vel = this.dir.clone().multiplyScalar(3.4)
    const flat = tossed(s, 0.02, 2.6, 0.12)
    const x = this.kingFoot.x + vel.x * flat.airtime, z = this.kingFoot.z + vel.z * flat.airtime
    const over = !onBoard(x, z)
    const run = over ? s : flat.airtime
    king.obj.position.copy(this.kingFoot).addScaledVector(vel, run)
    king.obj.position.y = over ? 2.6 * s - 4.5 * s * s : flat.y
    const spins = over ? s * 7 : Math.min(flat.airtime * 9, Math.PI * 2.5) // ends on his side
    king.obj.quaternion.copy(tilt(this.dir, flat.down && !over ? Math.PI / 2 : spins))
  }

  /** Splinters from the point of the blow. */
  private scatter(w: number) {
    const { style } = this.spec, { hit } = timing(style)
    const at = style === 'pawn' ? hit + 900 : hit
    const age = (w - at) / 1000, d = this.dummy
    const from = this.kingFoot.clone().addScaledVector(this.dir, style === 'pawn' ? 0.9 : 0)
    this.chips.visible = style !== 'draw' && style !== 'yield' && age >= 0
    if (!this.chips.visible) return
    for (let i = 0; i < this.chips.count; i++) {
      const out = new THREE.Vector3(rand(i, 7) - 0.5, 0, rand(i, 8) - 0.5).normalize().multiplyScalar(0.4 + rand(i, 9) * 2)
      out.addScaledVector(this.dir, 0.3 + rand(i, 10))
      const flat = tossed(age, style === 'pawn' ? 0.15 : 0.3 + rand(i, 11) * 0.5, rand(i, 12) * 3, 0.02)
      d.position.set(from.x + out.x * flat.airtime, flat.y, from.z + out.z * flat.airtime)
      d.rotation.set(flat.down ? Math.PI / 2 : age * 9 + i, rand(i, 13) * 6, flat.down ? 0 : age * 7)
      d.scale.setScalar(onBoard(d.position.x, d.position.z) ? 0.4 + rand(i, 14) : 0)
      d.updateMatrix()
      this.chips.setMatrixAt(i, d.matrix)
    }
    this.chips.instanceMatrix.needsUpdate = true
  }

  dispose() {
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose()
        for (const m of [o.material].flat()) m.dispose()
      }
    })
  }
}

function el(tag: string, cls: string, parent: HTMLElement, text = '') {
  const e = document.createElement(tag); e.className = cls; e.textContent = text; parent.appendChild(e)
  return e
}

/** The board's place on screen, inside its frame. */
function boardBox() {
  const board = document.querySelector<HTMLElement>('#game .bc-wrap, #game .bcp-wrap')
  const r = board?.getBoundingClientRect()
  if (board && r && r.width > 100) return new DOMRect(r.left + board.clientLeft, r.top + board.clientTop, board.clientWidth, board.clientHeight)
  const size = Math.min(window.innerWidth, window.innerHeight)
  return new DOMRect((window.innerWidth - size) / 2, (window.innerHeight - size) / 2, size, size)
}

/** Play the ending on the board; resolves when the viewer goes back to the game or asks for another. */
export async function playCinematic(o: FilmOptions, audio?: AudioContext, signal?: AbortSignal, onResult?: () => void): Promise<{ rematch: boolean }> {
  if (signal?.aborted) return { rematch: false }
  const spec = o.scene, total = duration(spec.style), { hit } = timing(spec.style)
  const root = el('div', 'cine', document.body)
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', spec.title)
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.domElement.className = 'cine-canvas'
  root.appendChild(renderer.domElement)
  el('div', 'cine-vignette', root)
  const title = el('div', 'cine-title', root, spec.title)
  // The result, in the game's own dress.
  const panel = el('div', 'cine-panel', root)
  el('b', '', panel, spec.style === 'draw' ? spec.title : spec.winner === 'w' ? 'White wins' : 'Black wins')
  el('i', '', panel, spec.style === 'draw' ? spec.line : `${spec.title} · ${spec.line}`)
  const list = el('dl', '', panel)
  for (const [label, value] of o.stats?.rows ?? []) { const row = el('div', '', list); el('dt', '', row, label); el('dd', '', row, value) }
  const actions = el('div', 'cine-actions', panel)
  const rematch = el('button', '', actions, 'Rematch')
  const again = el('button', '', actions, 'Watch again')
  const back = el('button', '', actions, 'View board')
  // Quietly on offer, never pushed: the finish is theirs to keep.
  const keep = spec.style !== 'draw' && canRecord() ? el('button', 'cine-keep', actions, 'Keep this finish') as HTMLButtonElement : undefined

  // The room behind the board takes the colour of the page, darkened so the pieces stand out.
  const page = new THREE.Color(getComputedStyle(document.body).backgroundColor)
  const film = new Film(spec, o.orientation, page.multiplyScalar(0.8))
  const pmrem = new THREE.PMREMGenerator(renderer)
  film.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  film.scene.environmentIntensity = 0.35

  const fit = () => {
    const r = boardBox()
    Object.assign(root.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
    renderer.setSize(r.width, r.height, false)
    film.camera.aspect = r.width / Math.max(1, r.height)
    film.camera.updateProjectionMatrix()
  }
  fit()
  window.addEventListener('resize', fit)
  // Draw the broken king once before the clock starts, so nothing is built in mid-blow.
  for (const at of [realAt(spec.style, hit + 200), total, 0]) { film.render(at); renderer.render(film.scene, film.camera) }
  const sound = audio && o.volume > 0 ? await renderSound(spec.style).catch(() => undefined) : undefined

  let source: AudioBufferSourceNode | undefined
  const playSound = () => {
    source?.stop()
    source = undefined
    if (!sound || !audio) return
    void audio.resume()
    const g = audio.createGain(); g.gain.value = o.volume; g.connect(audio.destination)
    source = audio.createBufferSource(); source.buffer = sound; source.connect(g); source.start()
  }
  const draw = (t: number) => {
    film.render(t)
    renderer.render(film.scene, film.camera)
    renderer.domElement.style.opacity = String(Math.min(1, t / 320)) // the flat board dissolves into this one
    const after = t - realAt(spec.style, hit)
    title.classList.toggle('on', spec.style !== 'draw' && after > 1100 && !root.classList.contains('ended'))
  }

  const beats = cues(spec.style)
  let raf = 0, start = 0, struck = 0, ended = false
  const finish = () => {
    ended = true
    root.classList.add('ended')
    title.classList.remove('on')
    onResult?.()
  }
  const loop = (now: number) => {
    if (!start) { start = now; playSound() }
    const t = Math.min(total, now - start)
    draw(t)
    for (; struck < beats.length && t >= beats[struck]!.t; struck++) {
      const kind = beats[struck]!.kind
      if (kind === 'crack' || kind === 'shatter') buzz('blunt')
      else if (kind === 'thud') buzz('fall')
      else if (kind === 'tap') buzz('step')
    }
    if (t >= total) finish()
    else raf = requestAnimationFrame(loop)
  }
  const run = () => {
    cancelAnimationFrame(raf)
    start = 0; struck = 0; ended = false
    root.classList.remove('ended')
    raf = requestAnimationFrame(loop)
  }
  if (import.meta.env.DEV) (window as unknown as { __film?: unknown }).__film = { film, draw, total, hold: () => cancelAnimationFrame(raf) }
  run()

  return new Promise((resolve) => {
    let done = false
    const filming = new AbortController()
    const close = (rematchWanted = false) => {
      if (done) return
      done = true
      cancelAnimationFrame(raf)
      filming.abort()
      source?.stop()
      navigator.vibrate?.(0)
      window.removeEventListener('resize', fit)
      window.removeEventListener('keydown', key)
      film.dispose(); pmrem.dispose(); renderer.dispose(); renderer.forceContextLoss()
      root.remove()
      resolve({ rematch: rematchWanted })
    }
    const skip = () => {
      // A finger still on the board at checkmate must not skip the finish unseen.
      if (ended || !start || performance.now() - start < 700) return
      cancelAnimationFrame(raf)
      source?.stop()
      draw(total)
      finish()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      else if ((e.key === ' ' || e.key === 'Enter') && !(e.target as HTMLElement).closest('button')) { e.preventDefault(); skip() }
    }
    window.addEventListener('keydown', key)
    signal?.addEventListener('abort', () => close())
    root.addEventListener('pointerdown', (e) => { if (!(e.target as HTMLElement).closest('button')) skip() })
    rematch.addEventListener('click', () => close(true))
    again.addEventListener('click', run)
    let clip: Blob | undefined, busy = false
    keep?.addEventListener('click', async () => {
      if (busy) return
      busy = true
      if (!clip) { // film it: watched again from the approach as it records
        cancelAnimationFrame(raf)
        source?.stop()
        root.classList.remove('ended')
        clip = await record({
          view: renderer.domElement, audio, sound, volume: o.volume, signal: filming.signal,
          from: 700, to: total, caption: `${spec.title} · ${spec.line}`,
          frame: (t) => { draw(t); return 0 },
        }).catch((e) => { console.warn('[cine] could not record', e); return undefined })
        if (done) return
        draw(total)
        root.classList.add('ended')
        keep.textContent = clip ? 'Share clip' : 'Recording not available'
        keep.disabled = !clip
      } else if ((await give(clip)) === 'saved') keep.textContent = 'Saved to downloads'
      busy = false
    })
    back.addEventListener('click', () => close())
  })
}
