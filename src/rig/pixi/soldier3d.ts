// The soldiers the 2D sprites are drawn from: Microsoft Rocketbox bodies (MIT) driven by Quaternius
// animation clips (CC0). The two skeletons differ, so each target bone takes the *world rotation
// change* of its source bone, corrected for the different rest directions.
import * as THREE from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import { TEAM } from '../appearance'
import type { Appearance } from '../types'
import type { WeaponClass } from '../../core/types'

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
function buildWeapon(kind: WeaponClass, metal: number) {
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

/** A long gun pointing along +X from the grip. */
function buildGun(metal: number) {
  const group = new THREE.Group()
  const piece = (w: number, h: number, d: number, color: number, x: number, y: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }))
    m.position.set(x, y, 0); group.add(m)
  }
  piece(0.72, 0.035, 0.035, metal, 0.38, 0.045) // barrel
  piece(0.42, 0.05, 0.05, 0x5a3a22, 0.16, 0.01) // fore-stock
  piece(0.22, 0.09, 0.045, 0x4a2f1b, -0.12, -0.02) // butt
  return { group, reach: 0.76 }
}

/** Attack clip per weapon class, for the soldiers (the 2D sprites). */
const SOLDIER_ATTACK: Record<WeaponClass, string> = { blade: 'Sword_Regular_A', blunt: 'Sword_Regular_B', polearm: 'Sword_Regular_A', ranged: 'Spell_Simple_Shoot', unarmed: 'Melee_Hook' }

export interface Kit {
  bodies: Record<'m' | 'f', { model: THREE.Group; maps: Record<string, THREE.Texture> }>
  source: THREE.Group
  clips: THREE.AnimationClip[]
}
const PARTS = ['body', 'head', 'helmet', 'equipment', 'knife'] as const
let pending: Promise<Kit> | undefined

export function loadHumans(): Promise<Kit> {
  return (pending ??= load().catch((e) => { pending = undefined; throw e }))
}

async function load(): Promise<Kit> {
  const base = `${import.meta.env.BASE_URL}cine/`
  const manager = new THREE.LoadingManager()
  // The FBX files point at TGA textures we don't ship; swap in our own after loading.
  const blank = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  manager.setURLModifier((url) => (/\.(tga|png|bmp|psd|tiff?)$/i.test(url) ? blank : url))
  const fbx = new FBXLoader(manager)
  const gltf = new GLTFLoader()
  const images = new THREE.TextureLoader()
  const body = async (g: 'm' | 'f') => {
    const model = await fbx.loadAsync(`${base}${g}/model.fbx`)
    const maps: Record<string, THREE.Texture> = {}
    await Promise.all(PARTS.map(async (p) => {
      if (p === 'knife' && g === 'f') return
      const t = await images.loadAsync(`${base}${g}/${p}.jpg`)
      t.colorSpace = THREE.SRGBColorSpace
      maps[p] = t
    }))
    return { model, maps }
  }
  const [m, f, a, b] = await Promise.all([body('m'), body('f'), gltf.loadAsync(`${base}anim/ual1.glb`), gltf.loadAsync(`${base}anim/ual2.glb`)])
  return { bodies: { m, f }, source: a.scene, clips: [...a.animations, ...b.animations] }
}

/** source bone, target bone, and the child each uses to define which way the bone points. */
const MAP: [string, string, string?, string?][] = [
  ['pelvis', 'Pelvis', 'spine_01', 'Spine'], ['spine_01', 'Spine', 'spine_02', 'Spine1'], ['spine_02', 'Spine1', 'spine_03', 'Spine2'],
  ['spine_03', 'Spine2', 'neck_01', 'Neck'], ['neck_01', 'Neck', 'Head', 'Head'], ['Head', 'Head'],
  ...(['l', 'r'] as const).flatMap((s) => {
    const S = s.toUpperCase()
    const limb: [string, string, string?, string?][] = [
      [`clavicle_${s}`, `${S} Clavicle`, `upperarm_${s}`, `${S} UpperArm`], [`upperarm_${s}`, `${S} UpperArm`, `lowerarm_${s}`, `${S} Forearm`],
      [`lowerarm_${s}`, `${S} Forearm`, `hand_${s}`, `${S} Hand`], [`hand_${s}`, `${S} Hand`, `middle_01_${s}`, `${S} Finger2`],
      [`thigh_${s}`, `${S} Thigh`, `calf_${s}`, `${S} Calf`], [`calf_${s}`, `${S} Calf`, `foot_${s}`, `${S} Foot`], [`foot_${s}`, `${S} Foot`, `ball_${s}`, `${S} Toe0`],
    ]
    for (const [i, finger] of ['thumb', 'index', 'middle', 'ring', 'pinky'].entries()) {
      limb.push([`${finger}_01_${s}`, `${S} Finger${i}`, `${finger}_02_${s}`, `${S} Finger${i}1`], [`${finger}_02_${s}`, `${S} Finger${i}1`, `${finger}_03_${s}`, `${S} Finger${i}2`])
    }
    return limb
  }),
]

const norm = (s: string) => s.replace(/^Bip\d+/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase()
function index(root: THREE.Object3D) {
  const m = new Map<string, THREE.Object3D>()
  root.traverse((o) => { if (!m.has(norm(o.name))) m.set(norm(o.name), o) })
  return (name: string) => m.get(norm(name))
}
const wpos = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())
const wquat = (o: THREE.Object3D) => o.getWorldQuaternion(new THREE.Quaternion())
/** Yaw that turns a character (by its feet, toes pointing forward) to face +X. */
function yawToX(get: (n: string) => THREE.Object3D | undefined, foot: string[], toe: string[]) {
  const d = new THREE.Vector3()
  foot.forEach((f, i) => d.add(wpos(get(toe[i]!)!).sub(wpos(get(f)!))))
  return Math.atan2(d.z, d.x)
}

interface Link { src: THREE.Object3D; dst: THREE.Object3D; srcRestInv: THREE.Quaternion; dstAligned: THREE.Quaternion }

export class Soldier {
  readonly root = new THREE.Group()
  private rig = new THREE.Group() // turns the model to face +X
  private srcRig = new THREE.Group()
  private mixer: THREE.AnimationMixer
  private actions = new Map<string, THREE.AnimationAction>()
  private links: Link[] = []
  private pelvis: { src: THREE.Object3D; dst: THREE.Object3D; srcRest: THREE.Vector3; dstRest: THREE.Vector3; ratio: number }
  private weapon: THREE.Group

  constructor(kit: Kit, private look: Appearance) {
    const { model, maps } = kit.bodies[look.gender]
    const body = SkeletonUtils.clone(model) as THREE.Group
    const team = TEAM[look.side]
    // One uniform, two armies: ivory for White, red for Black.
    const [r, g, b] = look.side === 'w' ? [1.9, 1.75, 1.35] : [0.5, 0.2, 0.22]
    const tint = new THREE.Color().setRGB(r!, g!, b!)
    body.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      o.frustumCulled = false
      const swap = (old: THREE.Material) => {
        const n = old.name.toLowerCase()
        const part = PARTS.find((p) => n.includes(p === 'equipment' ? 'equip' : p))
        const mat = new THREE.MeshLambertMaterial({ map: part ? maps[part] : maps.body, name: old.name })
        if (n.includes('opacity')) mat.visible = false // hair/lash cards: their alpha texture isn't shipped
        if (part !== 'head' && part !== 'knife') mat.color.copy(tint)
        return mat
      }
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material)
    })
    this.rig.add(body)
    this.root.add(this.rig)

    const source = SkeletonUtils.clone(kit.source) as THREE.Group
    this.srcRig.add(source)
    this.mixer = new THREE.AnimationMixer(source)
    for (const c of kit.clips) this.actions.set(c.name, this.mixer.clipAction(c))
    const s = index(source), d = index(body)
    this.srcRig.updateMatrixWorld(true)
    this.rig.updateMatrixWorld(true)
    this.srcRig.rotation.y = yawToX(s, ['foot_l', 'foot_r'], ['ball_l', 'ball_r'])
    this.rig.rotation.y = yawToX(d, ['L Foot', 'R Foot'], ['L Toe0', 'R Toe0'])
    this.srcRig.updateMatrixWorld(true)
    this.rig.updateMatrixWorld(true)
    // Size the body to a real height (the FBX is in centimetres), scaled by rank, feet on the floor.
    const headY = () => wpos(d('Head')!).y
    const footY = () => wpos(d('L Toe0')!).y
    const scale = (1.68 * look.scale) / (headY() - footY())
    this.rig.scale.setScalar(scale)
    this.rig.updateMatrixWorld(true)
    this.rig.position.y = 0.02 - footY()
    this.rig.updateMatrixWorld(true)

    for (const [from, to, fromChild, toChild] of MAP) {
      const src = s(from), dst = d(to)
      if (!src || !dst) continue
      const align = new THREE.Quaternion()
      const sc = fromChild ? s(fromChild) : undefined, dc = toChild ? d(toChild) : undefined
      if (sc && dc) align.setFromUnitVectors(wpos(dc).sub(wpos(dst)).normalize(), wpos(sc).sub(wpos(src)).normalize())
      this.links.push({ src, dst, srcRestInv: wquat(src).invert(), dstAligned: align.multiply(wquat(dst)) })
    }
    // Parents must be posed before children.
    const order = new Map<THREE.Object3D, number>()
    let n = 0
    body.traverse((o) => { order.set(o, n++) })
    this.links.sort((a, b) => order.get(a.dst)! - order.get(b.dst)!)
    const sp = s('pelvis')!, dp = d('Pelvis')!
    this.pelvis = { src: sp, dst: dp, srcRest: wpos(sp), dstRest: wpos(dp), ratio: wpos(dp).y / wpos(sp).y }

    // The soldiers' shooting clip holds out the left arm, so a bow goes there.
    const H = look.weapon === 'ranged' ? 'L' : 'R'
    const hand = d(`${H} Hand`)!
    const grip = wpos(d(`${H} Finger2`)!).sub(wpos(hand)).multiplyScalar(0.9)
    this.weapon = look.weapon === 'ranged' && look.pieceType === 'r' ? buildGun(team.metal).group : buildWeapon(look.weapon, team.metal).group
    const s2 = hand.getWorldScale(new THREE.Vector3())
    this.weapon.scale.set(this.weapon.scale.x / s2.x, this.weapon.scale.y / s2.y, this.weapon.scale.z / s2.z)
    this.weapon.quaternion.copy(wquat(hand).invert()) // weapons are built pointing +X, "forward" at rest
    this.weapon.position.copy(hand.worldToLocal(wpos(hand).add(grip)))
    hand.add(this.weapon)

    const arm = d('L UpperArm')!
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.018, 6, 14), new THREE.MeshLambertMaterial({ color: team.trim, emissive: team.trim, emissiveIntensity: 0.25 }))
    const along = wpos(d('L Forearm')!).sub(wpos(arm))
    const s3 = arm.getWorldScale(new THREE.Vector3())
    band.scale.set(1 / s3.x, 1 / s3.y, 1 / s3.z)
    band.quaternion.copy(wquat(arm).invert().multiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), along.clone().normalize())))
    band.position.copy(arm.worldToLocal(wpos(arm).add(along.multiplyScalar(0.45))))
    arm.add(band)
    if (look.pieceType === 'k' || look.pieceType === 'q') this.crown(d('Head')!)
    this.set([['Idle_Loop', 0, 1]])
  }

  /** A tall spiked crown: rank has to read at sprite size. */
  private crown(head: THREE.Object3D) {
    const white = this.look.side === 'w'
    const gold = new THREE.MeshLambertMaterial(white ? { color: 0xf2bc2c, emissive: 0x5a3c00 } : { color: 0x1c1c22, emissive: 0x2a0206 })
    const point = white ? gold : new THREE.MeshLambertMaterial({ color: 0xd8101f, emissive: 0x70040a })
    const crown = new THREE.Group()
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.138, 0.085, 14, 1, true), gold)
    ring.material.side = THREE.DoubleSide
    crown.add(ring)
    for (let i = 0; i < 8; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.034, i % 2 ? 0.11 : 0.17, 5), point)
      spike.position.set(Math.cos((i * Math.PI) / 4) * 0.142, i % 2 ? 0.095 : 0.125, Math.sin((i * Math.PI) / 4) * 0.142)
      crown.add(spike)
    }
    const size = head.getWorldScale(new THREE.Vector3())
    crown.scale.set(1 / size.x, 1 / size.y, 1 / size.z)
    crown.quaternion.copy(wquat(head).invert())
    crown.position.copy(head.worldToLocal(wpos(head).add(new THREE.Vector3(0, 0.21, 0))))
    head.add(crown)
  }

  /** Blend of clips at explicit times -> source pose -> target bones. */
  private set(layers: [name: string, seconds: number, weight: number][]) {
    for (const a of this.actions.values()) a.stop()
    for (const [name, seconds, weight] of layers) {
      const a = this.actions.get(name)!
      a.reset().play()
      a.time = Math.min(seconds, a.getClip().duration - 1e-3)
      a.weight = weight
    }
    this.mixer.update(0)
    // Solve in the actor's own space, so moving or turning the root never affects the retarget.
    const parent = this.root.parent, pos = this.root.position.clone(), quat = this.root.quaternion.clone()
    this.root.parent = null; this.root.position.set(0, 0, 0); this.root.quaternion.identity()
    this.srcRig.updateMatrixWorld(true)
    this.root.updateMatrixWorld(true)
    const p = this.pelvis
    const at = wpos(p.src).sub(p.srcRest).multiplyScalar(p.ratio).add(p.dstRest)
    p.dst.position.copy(p.dst.parent!.worldToLocal(at))
    p.dst.updateWorldMatrix(false, false)
    const q = new THREE.Quaternion()
    for (const l of this.links) {
      q.copy(wquat(l.src)).multiply(l.srcRestInv).multiply(l.dstAligned) // world rotation wanted
      l.dst.quaternion.copy(wquat(l.dst.parent!).invert().multiply(q))
      l.dst.updateWorldMatrix(false, false)
    }
    this.root.parent = parent; this.root.position.copy(pos); this.root.quaternion.copy(quat)
    this.root.updateMatrixWorld(true)
  }

  // The soldiers' poses, for the 2D sprites.
  private shot(name: string, p: number, from = 'Sword_Idle', mix = 1) {
    const d = this.actions.get(name)!.getClip().duration
    this.set([[from, 0, 1 - mix], [name, p * d, mix]])
  }
  walk(progress: number) { this.shot('Walk_Loop', ((progress * 2.4) / this.actions.get('Walk_Loop')!.getClip().duration) % 1) }
  cower() { this.shot('Idle_Loop', 0) }
  attack(p: number) { this.shot(SOLDIER_ATTACK[this.look.weapon], p, 'Sword_Idle', Math.min(1, p * 8)) }
  die(p: number) { this.shot('Death01', p, 'Idle_Loop', Math.min(1, p * 5)) }
  kneel(p: number) {
    const d = this.actions.get('Fixing_Kneeling')!.getClip().duration
    this.shot('Fixing_Kneeling', 0.4 / d, 'Idle_Loop', p * p * (3 - 2 * p))
  }
}
