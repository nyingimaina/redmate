// Realistic fighters: Microsoft Rocketbox bodies (MIT) driven live by Quaternius animation clips (CC0).
// The two skeletons differ, so every frame each target bone takes the *world rotation change* of its
// source bone, corrected for the different rest directions. No baked files; a frozen clock just holds.
import * as THREE from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import { TEAM } from '../rig/appearance'
import type { Appearance } from '../rig/types'
import type { WeaponClass } from '../core/types'
import { buildWeapon } from './fighter'
import type { Performer } from './performer'

interface Kit {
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

const CLIP_FOR: Record<WeaponClass, string[]> = { blade: ['Sword_Attack', 'Sword_Regular_A'], blunt: ['Sword_Regular_B', 'Sword_Attack'], polearm: ['Sword_Regular_A'], ranged: ['Spell_Simple_Shoot'], unarmed: ['Melee_Hook', 'Punch_Cross'] }

interface Link { src: THREE.Object3D; dst: THREE.Object3D; srcRestInv: THREE.Quaternion; dstAligned: THREE.Quaternion }

export class Human implements Performer {
  readonly root = new THREE.Group()
  readonly tip = new THREE.Object3D()
  private rig = new THREE.Group() // turns the model to face +X
  private srcRig = new THREE.Group()
  private mixer: THREE.AnimationMixer
  private actions = new Map<string, THREE.AnimationAction>()
  private links: Link[] = []
  private pelvis: { src: THREE.Object3D; dst: THREE.Object3D; srcRest: THREE.Vector3; dstRest: THREE.Vector3; ratio: number }
  private attackName: string
  private gun?: THREE.Object3D

  constructor(kit: Kit, look: Appearance, attackId: string, private firearm = false) {
    const { model, maps } = kit.bodies[look.gender]
    const body = SkeletonUtils.clone(model) as THREE.Group
    const team = TEAM[look.side]
    // One uniform, two armies: ivory-sand for White, deep oxblood for Black.
    const tint = look.side === 'w' ? new THREE.Color().setRGB(1.9, 1.75, 1.35) : new THREE.Color().setRGB(0.5, 0.2, 0.22)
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
    const options = CLIP_FOR[look.weapon]
    this.attackName = firearm ? 'Pistol_Shoot' : options[[...attackId].reduce((n, c) => n + c.charCodeAt(0), 0) % options.length]!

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

    this.dress(d, look, team)
  }

  /** Weapon in the right hand, a team armband, and a crown for the king. */
  private dress(d: (n: string) => THREE.Object3D | undefined, look: Appearance, team: (typeof TEAM)['w' | 'b']) {
    const attach = (obj: THREE.Object3D, bone: THREE.Object3D, worldQuat: THREE.Quaternion, offset = new THREE.Vector3()) => {
      // Place in world terms, then let the bone carry it (undoing the FBX's centimetre scale).
      const s = bone.getWorldScale(new THREE.Vector3())
      obj.scale.set(1 / s.x, 1 / s.y, 1 / s.z)
      obj.quaternion.copy(wquat(bone).invert().multiply(worldQuat))
      obj.position.copy(bone.worldToLocal(wpos(bone).add(offset)))
      bone.add(obj)
    }
    // The shooting clip holds out the left arm, so the bow goes there.
    const H = look.weapon === 'ranged' && !this.firearm ? 'L' : 'R'
    const hand = d(`${H} Hand`)!
    const grip = wpos(d(`${H} Finger2`)!).sub(wpos(hand)).multiplyScalar(0.9)
    const { group, reach } = this.firearm ? buildGun(team.metal) : buildWeapon(look.weapon, team.metal)
    const fwd = new THREE.Quaternion() // weapons are built pointing +X, which is "forward" at rest
    attach(group, hand, fwd, grip)
    if (this.firearm) this.gun = group
    this.tip.position.x = reach
    group.add(this.tip)
    const arm = d('L UpperArm')!
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.018, 6, 14), new THREE.MeshLambertMaterial({ color: team.trim, emissive: team.trim, emissiveIntensity: 0.25 }))
    const along = wpos(d('L Forearm')!).sub(wpos(arm))
    attach(band, arm, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), along.clone().normalize()), along.multiplyScalar(0.45))
    if (look.pieceType === 'k' || look.pieceType === 'q') {
      const gold = new THREE.MeshLambertMaterial({ color: 0xd9a21b, emissive: 0x3a2600 })
      const crown = new THREE.Group()
      crown.add(new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.125, 0.06, 12, 1, true), gold))
      for (let i = 0; i < 8; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.09, 5), gold); sp.position.set(Math.cos(i * Math.PI / 4) * 0.128, 0.07, Math.sin(i * Math.PI / 4) * 0.128); crown.add(sp) }
      attach(crown, d('Head')!, new THREE.Quaternion(), new THREE.Vector3(0, 0.2 * look.scale, 0))
    }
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
    // Keep a gun level and on target: the actor faces +X here, so cancel the hand's rotation.
    if (this.gun) this.gun.quaternion.copy(wquat(this.gun.parent!).invert())
    this.root.parent = parent; this.root.position.copy(pos); this.root.quaternion.copy(quat)
    this.root.updateMatrixWorld(true)
  }

  private loop(name: string, seconds: number) {
    return seconds % this.actions.get(name)!.getClip().duration
  }
  walk(progress: number) { this.set([['Walk_Loop', this.loop('Walk_Loop', progress * 2.4), 1]]) }
  idle(worldMs: number) { this.set([['Sword_Idle', this.loop('Sword_Idle', worldMs / 1000), 1]]) }
  cower(worldMs: number) { this.set([['Idle_Loop', this.loop('Idle_Loop', worldMs / 1000), 1]]) }
  attack(p: number) {
    const d = this.actions.get(this.attackName)!.getClip().duration
    const w = Math.min(1, p * 8) // ease out of the walk
    this.set([['Sword_Idle', 0, 1 - w], [this.attackName, p * d, w]])
  }
  die(p: number, worldMs: number) {
    const d = this.actions.get('Death01')!.getClip().duration
    const w = Math.min(1, p * 5)
    this.set([['Idle_Loop', this.loop('Idle_Loop', worldMs / 1000), 1 - w], ['Death01', p * d, w]])
  }
  kneel(p: number) {
    // Frame held early in the clip: down on one knee, hands still.
    const w = p * p * (3 - 2 * p)
    this.set([['Idle_Loop', 0, 1 - w], ['Fixing_Kneeling', 0.4, w]])
  }
  dispose() { this.mixer.stopAllAction() }
}
