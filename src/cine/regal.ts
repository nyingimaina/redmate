// The regal finishes: after the blow, the winner is dressed and honoured. Each is one tradition from
// end to end (outfit, attendants, props), and like the rest of the ending it is a pure function of
// time, so it can be scrubbed and replayed.
import * as THREE from 'three'
import type { PieceType, Color } from '../core/types'
import type { Appearance } from '../rig/types'
import { Human, type Kit } from './human'
import { ARCHBISHOP, GRIOT, NOBLE, type Outfit, type RegalId } from './outfits'
import { ramp, smooth, lerp } from './duel'
import { carve } from './tabletop'

export interface View { pos: THREE.Vector3; look: THREE.Vector3 }

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const FRONT = -Math.PI / 2 // facing the camera (+z)
const step = (s: number, a: number, b: number) => smooth(ramp(s, a, b))

const mat = (color: number, glow = 0) => new THREE.MeshLambertMaterial({ color, emissive: glow })
function box(group: THREE.Group, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
  mesh.position.set(x, y, z)
  mesh.castShadow = mesh.receiveShadow = true
  group.add(mesh)
  return mesh
}
function ball(group: THREE.Group, m: THREE.Material, r: number, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), m)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  group.add(mesh)
  return mesh
}

export class Ceremony {
  readonly group = new THREE.Group()
  private attendants: Human[] = []
  private court: { obj: THREE.Group; phase: number }[] = []
  private sparks: THREE.Mesh[] = []
  private crown = new THREE.Group()
  private rug = new THREE.Group()
  private drums: THREE.Object3D[] = []
  private kora = new THREE.Group()

  /** `court`: the winner's surviving pieces, who watch from either side. */
  constructor(private kind: RegalId, kit: Kit, look: Appearance, side: Color, court: PieceType[], carved = false) {
    const gold = mat(0xe8b53a, 0x4a3000), red = mat(0x7a0a18, 0x200004), wood = mat(0x5a3218, 0x140a04)
    const attendant = (dress: Outfit) => {
      const h = new Human(kit, look, true, false, dress, carved)
      h.wear(1)
      h.holding(false)
      this.group.add(h.root)
      this.attendants.push(h)
    }
    const shapes = new Map<PieceType, THREE.BufferGeometry>()
    const ivory = side === 'w' ? mat(0xf4ead4, 0x5a5244) : mat(0x3a282e, 0x22101a)
    court.slice(0, 8).forEach((type, i) => {
      const obj = carve(type, side, shapes, ivory)
      const flank = i % 2 ? 1 : -1, row = Math.floor(i / 2)
      obj.position.set(flank * (1.35 + row * 0.2), 0, -0.2 - row * 0.62)
      this.group.add(obj)
      this.court.push({ obj, phase: i * 0.12 })
    })
    const spark = new THREE.OctahedronGeometry(0.03)
    const light = new THREE.MeshBasicMaterial({ color: 0xffe08a, toneMapped: false })
    for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(spark, light); this.sparks.push(m); this.group.add(m) }

    if (kind === 'canterbury') {
      attendant(ARCHBISHOP)
      // The throne on its dais.
      box(this.group, red, 1.5, 0.08, 1, 0, 0.04, -1.45)
      box(this.group, gold, 0.66, 0.08, 0.5, 0, 0.5, -1.55)
      box(this.group, red, 0.6, 0.06, 0.44, 0, 0.56, -1.54)
      box(this.group, gold, 0.7, 1.3, 0.08, 0, 1.15, -1.82)
      box(this.group, red, 0.52, 0.95, 0.04, 0, 1.2, -1.76)
      for (const x of [-0.32, 0.32]) {
        box(this.group, gold, 0.08, 0.5, 0.08, x, 0.25, -1.34)
        box(this.group, gold, 0.1, 0.07, 0.48, x, 0.8, -1.55)
        box(this.group, gold, 0.06, 0.28, 0.06, x, 0.66, -1.34)
        ball(this.group, gold, 0.07, x, 1.86, -1.82)
      }
      // The crown, carried until it is placed.
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.08, 16, 1, true), gold)
      ring.material.side = THREE.DoubleSide
      this.crown.add(ring)
      for (const turn of [0, Math.PI / 2]) { const arch = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.016, 6, 18, Math.PI), gold); arch.rotation.y = turn; arch.position.y = 0.03; this.crown.add(arch) }
      ball(this.crown, gold, 0.035, 0, 0.18, 0)
      this.group.add(this.crown)
    } else if (kind === 'mali') {
      attendant(GRIOT)
      // A carved stool, the griot's kora, and drums.
      box(this.group, wood, 0.62, 0.09, 0.44, 0, 0.5, -1.2)
      for (const x of [-0.24, 0.24]) box(this.group, wood, 0.09, 0.48, 0.3, x, 0.24, -1.2)
      box(this.group, gold, 0.64, 0.025, 0.46, 0, 0.555, -1.2)
      const gourd = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xc98a3a, 0x2a1400))
      gourd.rotation.x = Math.PI / 2
      this.kora.add(gourd)
      box(this.kora, wood, 0.045, 0.85, 0.045, 0, 0.3, 0.03)
      for (let i = -3; i <= 3; i++) { const s = box(this.kora, gold, 0.004, 0.66, 0.004, i * 0.02, 0.24, 0.12); s.rotation.x = -0.12 }
      this.group.add(this.kora)
      const skin = mat(0xe8d8b0, 0x302818)
      const profile = [[0.1, 0], [0.12, 0.02], [0.06, 0.2], [0.14, 0.38], [0.16, 0.46], [0, 0.46]].map(([r, y]) => new THREE.Vector2(r, y))
      for (const [x, z] of [[-1.05, 0.15], [-0.75, -0.3]] as const) {
        const drum = new THREE.Group()
        drum.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 18), wood))
        const head = new THREE.Mesh(new THREE.CircleGeometry(0.155, 18), skin); head.rotation.x = -Math.PI / 2; head.position.y = 0.463; drum.add(head)
        drum.position.set(x, 0, z)
        this.group.add(drum)
        this.drums.push(drum)
      }
    } else {
      attendant(NOBLE)
      attendant(NOBLE)
      box(this.rug, mat(0xf2efe6, 0x45423a), 1.3, 0.07, 0.8, 0, 0, 0)
      for (const x of [-0.5, 0, 0.5]) box(this.rug, mat(0x8e0b20), 0.05, 0.005, 0.8, x, 0.038, 0)
      this.group.add(this.rug)
      // A felt tent and horse-tail standards behind.
      const tent = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.95, 0.8, 24), mat(0xd8d0bc, 0x2a261e)); tent.position.set(0, 0.4, -2.9); this.group.add(tent)
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.55, 24), mat(0xb8ae96, 0x201c14)); roof.position.set(0, 1.07, -2.9); this.group.add(roof)
      for (const x of [-1.5, 1.5]) {
        box(this.group, wood, 0.05, 2.1, 0.05, x, 1.05, -1.3)
        const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 12), mat(0xf0ece0, 0x3a382e)); tail.rotation.x = Math.PI; tail.position.set(x, 1.82, -1.3); this.group.add(tail)
        ball(this.group, gold, 0.07, x, 2.14, -1.3)
      }
    }
  }

  /** The words for the top of the screen `s` seconds in. */
  words(s: number, winner: string) {
    if (this.kind === 'canterbury') return s > 3.2 ? `Long live the ${winner} King!` : ''
    if (this.kind === 'mali') return s > 3 ? `The griot sings of the ${winner} King` : ''
    return s > 4 ? `The ${winner} King is raised!` : ''
  }

  private burst(s: number, at: number, from: THREE.Vector3) {
    const age = s - at
    this.sparks.forEach((m, i) => {
      m.visible = age > 0 && age < 1.1
      const a = i * 2.4, up = ((i * 37) % 17) / 17
      m.position.set(from.x + Math.cos(a) * age * 0.75, from.y + (up * 1.4 - 0.4) * age - 0.5 * age * age, from.z + Math.sin(a) * age * 0.75)
      m.rotation.set(age * 7 + i, age * 5, 0)
      m.scale.setScalar(Math.max(0.01, 1 - age / 1.1))
    })
  }

  /** Stand `h` somewhere, facing a way, in a looping stance. */
  private stand(h: Human, x: number, z: number, facing: number, s: number, walking = false) {
    h.root.position.set(x, 0, z)
    h.root.rotation.set(0, facing, 0)
    h.pose({ act: walking ? 'walk' : 'dazed', p: s, mix: 1, limp: true })
  }

  /** Pose everyone `s` seconds in; `o` is where on the board it happens. Returns the shot. */
  update(s: number, king: Human, o: THREE.Vector3): View {
    this.group.position.copy(o)
    const change = 0.9
    const dressed = s >= change
    king.wear(dressed ? 1 : 0, dressed && this.kind === 'canterbury' && s < 3.1) // bare-headed until crowned
    king.holding(!dressed)
    let x = 0, y = 0, z = 0, facing = FRONT, sit = 0, seat = 0.55, walking = false
    const chest = v(0, 1.2, 0)

    for (const c of this.court) { // they bow once the honour is done
      c.obj.rotation.x = 0.42 * step(s, 5.6 + c.phase, 6.4 + c.phase)
    }
    if (this.kind === 'canterbury') {
      const walk = step(s, 3.7, 5.4)
      z = -1.45 * walk
      facing = lerp(FRONT, Math.PI / 2, step(s, 3.4, 3.8))
      facing = lerp(facing, FRONT, step(s, 5.3, 5.9))
      walking = s > 3.6 && s < 5.4
      sit = step(s, 5.9, 6.7)
      seat = 0.6
      const bishop = this.attendants[0]!
      const arrive = step(s, 0.9, 1.7), leave = step(s, 3.3, 4.2)
      const bx = lerp(lerp(1.7, 0.72, arrive), 1.25, leave)
      this.stand(bishop, bx, 0.12, Math.PI, s, (arrive > 0 && arrive < 1) || (leave > 0 && leave < 1))
      const lift = step(s, 1.7, 2.4) * (1 - step(s, 3.2, 3.6))
      bishop.arms([[0.75, -0.2 + lift * 0.75, 0.15], [0.9, 0.1 + lift * 0.6, -0.15]], [[0.75, -0.2 + lift * 0.75, 0.15], [0.9, 0.1 + lift * 0.6, -0.15]], step(s, 0.9, 1.4) * (1 - leave))
      // From between the bishop's hands, up and over, and down onto the head.
      const over = step(s, 2.4, 3.1), held = v(bx - 0.42, lerp(1.25, 2.12, step(s, 1.7, 2.4)), 0.1)
      const head = v(0, 1.93 * king.root.scale.y, 0.01)
      this.crown.position.copy(held.lerp(head, over))
      this.crown.visible = s > 0.9 && s < 3.1
      this.burst(s, s < 3 ? change : 3.1, s < 3 ? chest : v(0, 1.95, 0))
    } else if (this.kind === 'mali') {
      const walk = step(s, 1.7, 3.2)
      z = -1.2 * walk
      facing = lerp(FRONT, Math.PI / 2, step(s, 1.4, 1.8))
      facing = lerp(facing, FRONT, step(s, 3.1, 3.7))
      walking = s > 1.6 && s < 3.2
      sit = step(s, 3.7, 4.5)
      const griot = this.attendants[0]!
      const arrive = step(s, 0.6, 2.2), play = Math.sin(s * 9)
      const gx = lerp(2, 0.94, arrive)
      this.stand(griot, gx, -0.05, lerp(Math.PI, FRONT, step(s, 2, 2.6)), s, arrive > 0 && arrive < 1)
      griot.root.position.y = Math.abs(Math.sin(s * 4.5)) * 0.06 * ramp(s, 2.2, 2.6)
      griot.arms([[0.35, -0.75, 0.25], [0.8, 0.15 + play * 0.12, -0.6]], [[0.35, -0.55, 0.25], [0.8, 0.45 - play * 0.08, -0.5]], ramp(s, 2, 2.6))
      this.kora.position.set(gx - 0.03, lerp(-2, 0.98, ramp(s, 2.1, 2.2)) + griot.root.position.y, 0.26)
      this.drums.forEach((d, i) => d.scale.setScalar(1 + Math.max(0, Math.sin(s * 9 + i * Math.PI)) ** 6 * 0.08 * ramp(s, 1, 1.5)))
      this.burst(s, change, chest)
    } else {
      sit = step(s, 1.5, 2.3)
      seat = 0.34
      const up = step(s, 3.2, 4.6)
      y = up * 1.25
      this.rug.position.set(0, y + 0.05 + lerp(-0.2, 0, step(s, 1, 1.4)), 0)
      this.rug.visible = s > 1
      this.attendants.forEach((noble, i) => {
        const flank = i ? 1 : -1, arrive = step(s, 0.6, 2.4)
        this.stand(noble, flank * lerp(1.9, 0.93, arrive), 0, i ? Math.PI : 0, s + i, arrive > 0 && arrive < 1)
        const h = lerp(-0.85, 0.75, up)
        noble.arms([[0.65, h - 0.1, 0.12], [1, h + 0.15, -0.1]], [[0.65, h - 0.1, 0.12], [1, h + 0.15, -0.1]], step(s, 2.4, 3))
      })
      this.burst(s, s < 4.4 ? change : 4.6, s < 4.4 ? chest : v(0, 2, 0))
    }

    king.root.position.set(o.x + x, y, o.z + z)
    king.root.rotation.set(0, facing, 0)
    king.pose({ act: walking ? 'walk' : 'dazed', p: s, mix: 1, limp: true })
    if (sit > 0) king.sit(sit, y + seat)

    const push = step(s, 0, 7.5), back = this.kind === 'mongol' ? 0 : -z * 0.55
    return {
      pos: v(o.x + lerp(-0.6, 0, push), lerp(1.45, 1.75, push), o.z + lerp(4.5, 4.1, push) - back),
      look: v(o.x, this.kind === 'mongol' ? 1.05 + y * 0.5 : 1.05, o.z - 0.35 - back),
    }
  }

  dispose() {
    for (const h of this.attendants) h.dispose()
  }
}
