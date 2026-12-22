// A low-poly jointed fighter built in code from the same Appearance data the 2D paper-doll uses, and
// posed by the same clips. Local space: feet at the origin, facing +X, weapon arm on the near (+Z) side.
import * as THREE from 'three'
import { shade, TEAM } from '../rig/appearance'
import type { Appearance, JointValues } from '../rig/types'
import type { WeaponClass } from '../core/types'
import { attackClip, deathClip, REST, sampleClip } from '../rig/clips'
import type { Performer } from './performer'
import type { Pose } from './duel'

const mats = new Map<string, THREE.MeshLambertMaterial>()
const mat = (color: number, emissive = 0) => {
  const key = `${color}/${emissive}`
  let m = mats.get(key)
  if (!m) mats.set(key, (m = new THREE.MeshLambertMaterial({ color, emissive, flatShading: true })))
  return m
}
function part(geo: THREE.BufferGeometry, color: number, parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat(color))
  m.position.set(x, y, z)
  parent.add(m)
  return m
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
const cyl = (r1: number, r2: number, h: number, seg = 7) => new THREE.CylinderGeometry(r1, r2, h, seg)
const ball = (r: number) => new THREE.IcosahedronGeometry(r, 1)

/** A flat outline in the X/Y plane given a little thickness and a bevel, so edges catch the light. */
function plate(points: [number, number][], depth: number, color: number, glint = 0x000000) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.008, bevelSegments: 1 })
  geo.translate(0, 0, -depth / 2)
  return new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color, emissive: glint, specular: 0x888888, shininess: 60 }))
}
/** A round bar lying along X, centred at x. */
function bar(radius: number, length: number, color: number, x: number, sides = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, sides), new THREE.MeshPhongMaterial({ color, shininess: 20 }))
  m.rotation.z = -Math.PI / 2
  m.position.x = x
  return m
}

/** A weapon pointing along +X from the grip, and how far its business end reaches. */
export function buildWeapon(kind: WeaponClass, metal: number) {
  const group = new THREE.Group()
  const wood = 0x5a3a22, leather = 0x2b1c12, brass = 0xb8862b
  let reach = 0.2
  if (kind === 'blade') {
    group.add(plate([[0.07, -0.034], [0.62, -0.042], [0.8, -0.022], [0.9, 0.012], [0.72, 0.036], [0.07, 0.03]], 0.012, metal, 0x222222))
    group.add(bar(0.006, 0.56, 0x55585e, 0.37, 6)) // fuller
    group.add(plate([[0.04, -0.105], [0.075, -0.07], [0.07, 0.07], [0.04, 0.105], [0.025, 0.02], [0.025, -0.02]], 0.035, brass))
    group.add(bar(0.022, 0.14, leather, -0.045))
    for (const x of [-0.09, -0.055, -0.02, 0.015]) group.add(bar(0.026, 0.01, 0x4a3320, x))
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), new THREE.MeshPhongMaterial({ color: brass, shininess: 60 })); pommel.position.x = -0.135; group.add(pommel)
    reach = 0.9
  } else if (kind === 'blunt') {
    group.add(bar(0.024, 0.74, wood, 0.24), bar(0.03, 0.16, leather, -0.04), bar(0.034, 0.03, brass, 0.54))
    group.add(bar(0.058, 0.17, metal, 0.65))
    for (let i = 0; i < 6; i++) { // flanges round the head
      const flange = plate([[0.56, 0.045], [0.6, 0.125], [0.68, 0.135], [0.74, 0.045]], 0.014, metal)
      flange.rotation.x = (i * Math.PI) / 3
      group.add(flange)
    }
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.07, 8), new THREE.MeshPhongMaterial({ color: brass })); cap.rotation.z = -Math.PI / 2; cap.position.x = 0.775; group.add(cap)
    reach = 0.72
  } else if (kind === 'polearm') {
    group.add(bar(0.018, 1.52, wood, 0.34), bar(0.024, 0.2, leather, 0), bar(0.028, 0.08, brass, 1.1), bar(0.026, 0.05, brass, -0.41))
    group.add(plate([[1.13, -0.018], [1.22, -0.065], [1.42, 0], [1.22, 0.065], [1.13, 0.018]], 0.014, metal, 0x222222))
    reach = 1.4
  } else if (kind === 'ranged') {
    const curve = new THREE.CatmullRomCurve3([[-0.2, -0.56], [-0.04, -0.42], [0.03, -0.18], [0, 0], [0.03, 0.18], [-0.04, 0.42], [-0.2, 0.56]].map(([x, y]) => new THREE.Vector3(x, y, 0)))
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.017, 6), new THREE.MeshPhongMaterial({ color: wood, shininess: 20 })))
    const grip = bar(0.024, 0.12, leather, 0); grip.rotation.z = 0; group.add(grip)
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.2, -0.56, 0), new THREE.Vector3(-0.2, 0.56, 0)]), new THREE.LineBasicMaterial({ color: 0xe8dcc0 })))
    reach = 0.1
  }
  return { group, reach }
}

/** The kings' own weapons, so the two are never confused: White a greatsword, Black a war axe. */
export function buildKingWeapon(side: 'w' | 'b') {
  if (side === 'w') {
    const { group } = buildWeapon('blade', 0xf2f6ff)
    group.scale.set(1.22, 1.3, 1.3)
    return { group, reach: 0.9 }
  }
  const group = new THREE.Group()
  const iron = 0x3c4049, edge = 0xaab0bb
  group.add(bar(0.026, 1.1, 0x241610, 0.3), bar(0.033, 0.18, 0x5a0d12, -0.06), bar(0.036, 0.05, iron, -0.27))
  group.add(plate([[0.66, 0.02], [0.6, 0.2], [0.68, 0.3], [0.86, 0.29], [0.97, 0.17], [0.85, 0.02]], 0.02, edge, 0x1a1a1a)) // the bit
  group.add(plate([[0.72, -0.02], [0.76, -0.17], [0.8, -0.02]], 0.03, iron)) // back spike
  group.add(plate([[0.84, -0.028], [1.06, 0], [0.84, 0.028]], 0.02, edge)) // top spike
  group.add(bar(0.04, 0.2, iron, 0.76))
  return { group, reach: 0.9 }
}

export class Fighter {
  readonly root = new THREE.Group() // world placement + facing
  private body = new THREE.Group() // hop and fall
  private torso = new THREE.Group()
  private head = new THREE.Group()
  private arm: { shoulder: THREE.Group; elbow: THREE.Group }[] = []
  private leg: { hip: THREE.Group; knee: THREE.Group }[] = []
  /** Where the weapon tip is, for impact effects. */
  readonly tip = new THREE.Object3D()

  constructor(readonly look: Appearance) {
    const team = TEAM[look.side]
    const pants = look.side === 'w' ? 0xb9ab8c : 0x1a1216
    this.root.add(this.body)
    this.root.scale.setScalar(look.scale)
    // legs: hip -> thigh -> knee -> shin
    for (const z of [0.12, -0.12]) {
      const hip = new THREE.Group(); hip.position.set(0, 0.78, z); this.body.add(hip)
      part(cyl(0.095, 0.08, 0.4), pants, hip, 0, -0.2)
      const knee = new THREE.Group(); knee.position.y = -0.4; hip.add(knee)
      part(cyl(0.08, 0.07, 0.36), pants, knee, 0, -0.18)
      part(box(0.22, 0.09, 0.13), 0x2b1c12, knee, 0.05, -0.36)
      this.leg.push({ hip, knee })
    }
    this.torso.position.y = 0.78
    this.body.add(this.torso)
    part(cyl(0.21, 0.17, 0.56, 8), look.outfit, this.torso, 0, 0.29).scale.z = 1.15
    part(cyl(0.185, 0.185, 0.09, 8), look.trim, this.torso, 0, 0.05).scale.z = 1.15
    part(box(0.025, 0.46, 0.055), look.accent, this.torso, 0.205, 0.31).rotation.x = 0.6
    if (look.pieceType === 'b' || look.pieceType === 'q' || look.pieceType === 'k') {
      part(new THREE.ConeGeometry(0.34, 0.72, 9, 1, true), shade(look.outfit, 0.9), this.torso, 0, -0.26).material = mat(shade(look.outfit, 0.9))
    }
    if (look.pieceType === 'r') for (const z of [0.29, -0.29]) part(ball(0.13), team.metal, this.torso, 0, 0.53, z)
    if (look.pieceType === 'k' || look.pieceType === 'n') {
      const cape = part(box(0.035, 0.82, 0.4), shade(team.trim, 0.6), this.torso, -0.24, 0.12)
      cape.rotation.z = -0.16
    }
    // head
    this.head.position.y = 0.6
    this.torso.add(this.head)
    part(cyl(0.065, 0.07, 0.08), look.skin, this.head, 0, 0.02)
    part(ball(0.17), look.skin, this.head, 0, 0.19)
    for (const z of [0.065, -0.065]) part(box(0.03, 0.035, 0.035), 0x140c08, this.head, 0.16, 0.21, z)
    this.hairAndHat()
    // arms: shoulder -> upper -> elbow -> forearm -> hand (+ weapon on the near arm)
    for (const [i, z] of [0.27, -0.27].entries()) {
      const shoulder = new THREE.Group(); shoulder.position.set(0, 0.5, z); this.torso.add(shoulder)
      part(cyl(0.075, 0.062, 0.29), look.outfit, shoulder, 0, -0.14)
      const elbow = new THREE.Group(); elbow.position.y = -0.29; shoulder.add(elbow)
      part(cyl(0.062, 0.05, 0.27), look.outfit, elbow, 0, -0.13)
      part(cyl(0.064, 0.064, 0.05), look.trim, elbow, 0, -0.23)
      part(ball(0.06), look.skin, elbow, 0, -0.3)
      if (i === 0) this.weapon(elbow, team.metal)
      this.arm.push({ shoulder, elbow })
    }
  }

  private hairAndHat() {
    const { look } = this
    const team = TEAM[look.side]
    const h = this.head
    const hair = look.hair
    if (look.hairStyle !== 'shaved') {
      part(new THREE.SphereGeometry(0.185, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, h, -0.015, 0.21)
      if (look.hairStyle === 'long' || look.hairStyle === 'locs' || look.hairStyle === 'braids') for (const z of [-0.12, 0, 0.12]) part(cyl(0.05, 0.035, 0.32, 5), hair, h, -0.14, 0.08, z)
      if (look.hairStyle === 'bun') part(ball(0.09), hair, h, -0.14, 0.34)
      if (look.hairStyle === 'afro') part(ball(0.23), hair, h, -0.07, 0.27)
    }
    switch (look.pieceType) {
      case 'p': part(cyl(0.11, 0.18, 0.09, 9), team.trim, h, 0, 0.36); break
      case 'n': part(new THREE.SphereGeometry(0.2, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), team.metal, h, 0, 0.23); part(box(0.26, 0.16, 0.04), team.trim, h, -0.08, 0.45); break
      case 'b': part(new THREE.ConeGeometry(0.16, 0.36, 8), look.outfit, h, 0, 0.5); part(cyl(0.165, 0.165, 0.05, 8), team.trim, h, 0, 0.34); break
      case 'r': part(cyl(0.19, 0.19, 0.16, 8), team.metal, h, 0, 0.36); for (let i = 0; i < 4; i++) part(box(0.08, 0.08, 0.08), team.metal, h, Math.cos(i * Math.PI / 2) * 0.14, 0.47, Math.sin(i * Math.PI / 2) * 0.14); break
      case 'q':
      case 'k': {
        part(cyl(0.16, 0.14, 0.09, 8), 0xd9a21b, h, 0, 0.37)
        for (let i = 0; i < 6; i++) part(new THREE.ConeGeometry(0.035, 0.1, 5), 0xd9a21b, h, Math.cos(i * Math.PI / 3) * 0.135, 0.46, Math.sin(i * Math.PI / 3) * 0.135)
        if (look.pieceType === 'k') { part(box(0.035, 0.17, 0.035), 0xffd23f, h, 0, 0.55); part(box(0.035, 0.035, 0.11), 0xffd23f, h, 0, 0.57) }
        break
      }
    }
  }

  private weapon(elbow: THREE.Group, metal: number) {
    const { group, reach } = buildWeapon(this.look.weapon, metal)
    group.position.y = -0.3
    elbow.add(group)
    this.tip.position.x = reach
    group.add(this.tip)
  }

  /** Same sign convention as the paper-doll: + is away from the body / toward the facing direction. */
  pose(j: JointValues) {
    const [near, far] = [this.arm[0]!, this.arm[1]!]
    near.shoulder.rotation.z = 0.15 + j.armF
    far.shoulder.rotation.z = -(0.15 + j.armB)
    // Elbows and knees are not in the clip data: derive a believable bend so limbs don't look like sticks.
    near.elbow.rotation.z = Math.max(0.1, 0.9 - 0.32 * Math.abs(j.armF))
    far.elbow.rotation.z = 0.25 + 0.25 * Math.max(0, Math.sin(Math.abs(j.armB)))
    const crouch = Math.max(0, -j.hop) * 0.07
    for (const [i, l] of this.leg.entries()) {
      l.hip.rotation.z = (i === 0 ? j.legF : -j.legB) + crouch
      l.knee.rotation.z = -(crouch * 2 + 0.08 + 0.45 * Math.max(0, i === 0 ? -j.legF : j.legB))
    }
    this.torso.rotation.z = -j.torso
    this.head.rotation.z = -j.head
    this.body.position.y = j.hop * 0.022 - crouch * 0.18
  }

  /** 0 upright .. 1 flat on the back (topples away from the facing direction). */
  fall(u: number) {
    this.body.rotation.z = u * 1.5
    this.body.position.x = -0.1 * u
    this.body.position.y += 0.2 * u
  }

  dispose() {
    this.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
  }
}
export function disposeFighterMaterials() {
  for (const m of mats.values()) m.dispose()
  mats.clear()
}

/** The stand-in king if the realistic models cannot load. It cannot be cut apart. */
export class BlockPerformer implements Performer {
  private figure: Fighter
  hitAt = {}
  constructor(look: Appearance) { this.figure = new Fighter(look) }
  get root() { return this.figure.root }
  get tip() { return this.figure.tip }
  pose(p: Pose) {
    const at = (j: JointValues) => this.figure.pose(j)
    this.figure.fall(0)
    if (p.act === 'walk') { const s = p.p * 5; at({ ...REST, legF: 0.5 * Math.sin(s), legB: -0.5 * Math.sin(s), armF: 0.25, torso: 0.08, hop: Math.abs(Math.sin(s)) * 2 }) }
    else if (p.act === 'guard' || p.act === 'dazed') at({ ...REST, hop: Math.sin(p.p * 2.4) * 0.4 })
    else if (p.act === 'kneel') at({ ...REST, legF: 1.1 * p.mix, legB: -0.3 * p.mix, torso: 0.45 * p.mix, head: 0.4 * p.mix, hop: -10 * p.mix })
    else if (p.act === 'die') { at(sampleClip(deathClip(''), p.p)); this.figure.fall(Math.pow(Math.max(0, (p.p - 0.25) / 0.75), 2)) }
    else if (p.act === 'block' || p.act === 'hurt' || p.act === 'hurtHead' || p.act === 'knock' || p.act === 'roll') at({ ...REST, torso: -0.2 * p.mix, armF: 0.9 * p.mix, head: -0.1 * p.mix })
    else at(sampleClip(attackClip('', 'blade'), (p.after ?? 0) > 0 ? 0.6 + 0.4 * p.after! : 0.6 * p.p))
    this.figure.root.updateMatrixWorld(true)
  }
  arm() {}
  holding() {}
  sway() {}
  coil() {}
  tint() {}
  point(at: 'head' | 'neck' | 'chest' | 'waist' | 'arm') {
    const y = { head: 1.55, neck: 1.35, chest: 1.1, waist: 0.85, arm: 1.1 }[at]
    return this.figure.root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, y, 0))
  }
  cut() { return undefined }
  setCut() {}
  dispose() { this.figure.dispose() }
}
