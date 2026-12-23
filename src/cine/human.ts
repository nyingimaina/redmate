// Realistic fighters: Microsoft Rocketbox bodies (MIT) driven live by Quaternius animation clips (CC0).
// The two skeletons differ, so every frame each target bone takes the *world rotation change* of its
// source bone, corrected for the different rest directions. No baked files; a frozen clock just holds.
import { stepAt } from './dance'
import * as THREE from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import { TEAM } from '../rig/appearance'
import type { Appearance } from '../rig/types'
import { buildKingWeapon, buildWeapon } from './fighter'
import { buildArm } from './arsenal'
import { Robe } from './robe'
import { brass, carveBody, type Piece } from './carved'
import type { Outfit } from './outfits'
import type { WeaponId } from './finishers'
import type { BodyPoint, Part, Performer } from './performer'
import { SWING, type Act, type Pose, type Strike } from './duel'
import type { V } from './ragdoll'
import type { WeaponClass } from '../core/types'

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

/** Regal headwear, built standing on y = 0. */
function headgear(o: Outfit) {
  const g = new THREE.Group()
  const gold = new THREE.MeshLambertMaterial({ color: 0xe8b53a, emissive: 0x4a3000, side: THREE.DoubleSide })
  const cloth = new THREE.MeshLambertMaterial({ color: o.robe, emissive: o.robe, emissiveIntensity: 0.15, side: THREE.DoubleSide })
  const put = (geo: THREE.BufferGeometry, m: THREE.Material, y = 0) => { const mesh = new THREE.Mesh(geo, m); mesh.position.y = y; g.add(mesh); return mesh }
  if (o.head === 'arched') {
    put(new THREE.CylinderGeometry(0.14, 0.13, 0.08, 16, 1, true), gold)
    for (const turn of [0, Math.PI / 2]) put(new THREE.TorusGeometry(0.135, 0.016, 6, 18, Math.PI), gold, 0.03).rotation.y = turn
    put(new THREE.SphereGeometry(0.035, 10, 8), gold, 0.18)
  } else if (o.head === 'mitre') {
    const white = new THREE.MeshLambertMaterial({ color: 0xf6f1e2, emissive: 0x2a2820 })
    put(new THREE.CylinderGeometry(0.125, 0.125, 0.07, 14, 1, true), gold)
    put(new THREE.ConeGeometry(0.13, 0.24, 4), white, 0.15).scale.set(1, 1, 0.55)
  } else if (o.head === 'cap') {
    put(new THREE.CylinderGeometry(0.11, 0.135, 0.12, 16), cloth, 0.02)
    put(new THREE.CylinderGeometry(0.138, 0.138, 0.035, 16, 1, true), gold, -0.02)
  } else if (o.head === 'fur') {
    const fur = new THREE.MeshLambertMaterial({ color: 0x6b4a2c, emissive: 0x140c04 })
    put(new THREE.ConeGeometry(0.135, 0.2, 14), cloth, 0.09)
    put(new THREE.TorusGeometry(0.135, 0.052, 8, 18), fur).rotation.x = Math.PI / 2
    put(new THREE.SphereGeometry(0.028, 8, 6), gold, 0.2)
  }
  return g
}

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

const CLIP: Record<Act, string> = {
  guard: 'Sword_Idle', dazed: 'Idle_Loop', walk: 'Walk_Loop', slashA: 'Sword_Regular_A', slashB: 'Sword_Regular_B', slashC: 'Sword_Regular_C', heavy: 'Sword_Attack', thrust: 'Punch_Cross', shove: 'Melee_Hook',
  block: 'Sword_Block', hurt: 'Hit_Chest', hurtHead: 'Hit_Head', knock: 'Hit_Knockback', roll: 'Roll', die: 'Death01', kneel: 'Fixing_Kneeling',
}
/** The bone each severable part hangs from (the arm goes at the elbow, weapon and all). */
const CUT_AT: Record<Part, string> = { head: 'Head', arm: 'R Forearm', torso: 'Spine' }
const POINT: Record<BodyPoint, string> = { head: 'Head', neck: 'Neck', chest: 'Spine2', waist: 'Spine', arm: 'R Forearm' }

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

interface Link { src: THREE.Object3D; dst: THREE.Object3D; srcRestInv: THREE.Quaternion; dstAligned: THREE.Quaternion }

/**
 * Dress a king as their chess piece come to life: ivory or ebony, keeping only the light and shade
 * of the uniform (its camouflage colours would clash with the carved pieces around them).
 */
function carved(mat: THREE.MeshLambertMaterial, side: 'w' | 'b') {
  mat.color.set(side === 'w' ? 0xf4ead4 : 0x3b2a31)
  mat.emissive.set(side === 'w' ? 0x1c1810 : 0x10060a)
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        float shade = dot(texture2D(map, vMapUv).rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb *= 0.55 + 1.6 * sqrt(shade);
      #endif`)
    // A rim of light round the silhouette: gold for White, crimson for Black.
    const rim = side === 'w' ? 'vec3(1.0, 0.68, 0.2)' : 'vec3(1.0, 0.08, 0.14)'
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      outgoingLight += ${rim} * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.5) * 0.9;
      #include <opaque_fragment>`)
  }
  mat.customProgramCacheKey = () => 'carved-' + side
}

export class Human implements Performer {
  readonly root = new THREE.Group()
  readonly tip = new THREE.Object3D()
  private rig = new THREE.Group() // turns the model to face +X
  private srcRig = new THREE.Group()
  private mixer: THREE.AnimationMixer
  private actions = new Map<string, THREE.AnimationAction>()
  private links: Link[] = []
  private pelvis: { src: THREE.Object3D; dst: THREE.Object3D; srcRest: THREE.Vector3; dstRest: THREE.Vector3; ratio: number }
  private bone: (name: string) => THREE.Object3D | undefined
  private body: THREE.Group
  private weapon!: THREE.Group
  private own!: { group: THREE.Group; reach: number }
  private armed?: WeaponId
  private arsenal = new Map<WeaponId, { group: THREE.Group; reach: number }>()
  private shades: { mat: THREE.MeshLambertMaterial; base: THREE.Color; glow: THREE.Color }[] | undefined
  private weaponHome!: { parent: THREE.Object3D; position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }
  private crown?: THREE.Group
  private cape?: THREE.Group
  private robe?: Robe
  private loose: Partial<Record<Part, THREE.Group>> = {}
  private gone: Partial<Record<Part, boolean>> = {}
  private armGrip = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3(1, 1, 1) }
  private aim?: [number, number]
  private ownStretch = new THREE.Vector3(1, 1, 1)
  hitAt: Partial<Record<Act, number>> = {}
  /** Each ankle and foot as they stand at rest, floored: what stays put while the body sways. */
  private stance: { at: THREE.Vector3; turn: THREE.Quaternion }[] = []

  private carving: Piece[] = []
  private wardrobe: { robe: Robe; cape?: THREE.Group; head?: THREE.Group; items: THREE.Object3D[] }[] = []

  constructor(kit: Kit, private look: Appearance, private king = true, private firearm = false, private other?: Outfit, private turnedWood = false) {
    const { model, maps } = kit.bodies[look.gender]
    const body = SkeletonUtils.clone(model) as THREE.Group
    const team = TEAM[look.side]
    // One uniform, two armies: ivory for White, red for Black. The kings wear the board's own colours.
    const [r, g, b] = look.side === 'w' ? [1.9, 1.75, 1.35] : [0.5, 0.2, 0.22]
    const tint = new THREE.Color().setRGB(r!, g!, b!)
    body.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      o.frustumCulled = false
      const swap = (old: THREE.Material) => {
        const n = old.name.toLowerCase()
        const part = PARTS.find((p) => n.includes(p === 'equipment' ? 'equip' : p))
        const mat = new THREE.MeshLambertMaterial({ map: part ? maps[part] : maps.body, name: old.name })
        if (n.includes('opacity') || turnedWood) mat.visible = false // hair/lash cards: their alpha texture isn't shipped
        // A king goes bareheaded under his crown, without a soldier's harness.
        if (king && (part === 'helmet' || part === 'equipment' || part === 'knife')) mat.visible = false
        if (part !== 'head' && part !== 'knife') {
          if (king) carved(mat, look.side)
          else mat.color.copy(tint)
        }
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
    this.bone = d
    this.body = body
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
    if (turnedWood) this.carve(d, look)
    this.set([['Idle_Loop', 0, 1]])
    const toes = Math.min(wpos(d('L Toe0')!).y, wpos(d('R Toe0')!).y)
    this.stance = ['L Foot', 'R Foot'].map((n) => ({ at: wpos(d(n)!).add(new THREE.Vector3(0, 0.02 - toes, 0)), turn: wquat(d(n)!) }))
    this.root.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true })
  }

  /** The king's weapon, a team armband, a tall crown and his clothes. */
  private dress(d: (n: string) => THREE.Object3D | undefined, look: Appearance, team: (typeof TEAM)['w' | 'b']) {
    const attach = (obj: THREE.Object3D, bone: THREE.Object3D, worldQuat: THREE.Quaternion, offset = new THREE.Vector3()) => {
      // Place in world terms, then let the bone carry it (undoing the FBX's centimetre scale).
      const s = bone.getWorldScale(new THREE.Vector3())
      obj.scale.set(obj.scale.x / s.x, obj.scale.y / s.y, obj.scale.z / s.z)
      obj.quaternion.copy(wquat(bone).invert().multiply(worldQuat))
      obj.position.copy(bone.worldToLocal(wpos(bone).add(offset)))
      bone.add(obj)
    }
    // The soldiers' shooting clip holds out the left arm, so a bow goes there.
    const H = !this.king && look.weapon === 'ranged' && !this.firearm ? 'L' : 'R'
    const hand = d(`${H} Hand`)!
    const grip = wpos(d(`${H} Finger2`)!).sub(wpos(hand)).multiplyScalar(0.9)
    const { group, reach } = this.king ? buildKingWeapon(look.side) : this.firearm ? buildGun(team.metal) : buildWeapon(look.weapon, team.metal)
    const stretch = group.scale.x
    this.ownStretch.copy(group.scale)
    attach(group, hand, new THREE.Quaternion(), grip) // weapons are built pointing +X, "forward" at rest
    this.weapon = group
    this.weaponHome = { parent: hand, position: group.position.clone(), quaternion: group.quaternion.clone(), scale: group.scale.clone() }
    this.tip.position.x = reach / stretch
    group.add(this.tip)
    this.own = { group, reach: reach / stretch }

    const arm = d('L UpperArm')!
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.018, 6, 14), new THREE.MeshLambertMaterial({ color: team.trim, emissive: team.trim, emissiveIntensity: 0.25 }))
    const along = wpos(d('L Forearm')!).sub(wpos(arm))
    attach(band, arm, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), along.clone().normalize()), along.multiplyScalar(0.45))

    if (look.pieceType !== 'k' && look.pieceType !== 'q') return
    const gold = this.turnedWood ? brass() : look.side === 'w' ? new THREE.MeshLambertMaterial({ color: 0xf2bc2c, emissive: 0x5a3c00 }) : new THREE.MeshLambertMaterial({ color: 0x1c1c22, emissive: 0x2a0206 })
    const point = this.turnedWood || look.side === 'w' ? gold : new THREE.MeshLambertMaterial({ color: 0xd8101f, emissive: 0x70040a })
    const crown = new THREE.Group()
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.138, 0.085, 14, 1, true), gold)
    ring.material.side = THREE.DoubleSide
    crown.add(ring)
    for (let i = 0; i < 8; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.034, i % 2 ? 0.11 : 0.17, 5), point); sp.position.set(Math.cos(i * Math.PI / 4) * 0.142, i % 2 ? 0.095 : 0.125, Math.sin(i * Math.PI / 4) * 0.142); crown.add(sp) }
    attach(crown, d('Head')!, new THREE.Quaternion(), new THREE.Vector3(0, 0.21, 0))
    this.crown = crown
    if (!this.king) return

    const white = look.side === 'w'
    const war: Outfit = { robe: white ? 0xe9dcbc : 0x6d0a18, trim: 0xd9a93c, full: 1, cape: white ? 0x8c1020 : 0x24101c, ermine: true, head: 'spiked' }
    for (let dress of this.other ? [war, this.other] : [war]) {
      // A carving goes to war in nothing but its own turning and a crown; it dresses for ceremonies.
      const bare = this.turnedWood && dress === war
      if (bare) dress = { robe: dress.robe, trim: dress.trim, full: 1, head: dress.head }
      const items: THREE.Object3D[] = []
      const robe = new Robe(dress.robe, dress.trim, dress.full)
      if (!bare) { this.root.add(robe.group); items.push(robe.group) }
      if (dress.ermine) { // fur over the shoulders: white with black tails
        const fur = new THREE.Group()
        const pelt = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.068, 10, 26), new THREE.MeshLambertMaterial({ color: 0xf4f0e6 }))
        pelt.rotation.x = Math.PI / 2; pelt.scale.set(0.95, 1.3, 1)
        fur.add(pelt)
        const tail = new THREE.ConeGeometry(0.012, 0.045, 5)
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2, m = new THREE.Mesh(tail, new THREE.MeshLambertMaterial({ color: 0x151214 }))
          m.position.set(Math.cos(a) * 0.2, 0.035 - (i % 2) * 0.045, Math.sin(a) * 0.26); m.rotation.x = Math.PI
          fur.add(m)
        }
        attach(fur, d('Spine2')!, new THREE.Quaternion(), new THREE.Vector3(-0.015, 0.16, 0))
        items.push(fur)
      }
      if (dress.sash !== undefined) {
        const sash = new THREE.Mesh(new THREE.TorusGeometry(0.17 * dress.full, 0.04, 8, 24), new THREE.MeshLambertMaterial({ color: dress.sash, emissive: dress.sash, emissiveIntensity: 0.2 }))
        sash.rotation.x = Math.PI / 2; sash.scale.set(0.9, 1.05, 1)
        const band = new THREE.Group(); band.add(sash)
        attach(band, d('Spine')!, new THREE.Quaternion(), new THREE.Vector3(0, 0.06, 0))
        items.push(band)
      }
      let cape: THREE.Group | undefined
      if (dress.cape !== undefined) {
        const cloth = new THREE.PlaneGeometry(0.66, 1.3, 8, 12)
        const at = cloth.getAttribute('position') as THREE.BufferAttribute
        for (let i = 0; i < at.count; i++) { // flare toward the hem and fold the cloth
          const x = at.getX(i), down = 0.65 - at.getY(i)
          at.setXYZ(i, x * (0.72 + down * 0.55), at.getY(i), Math.sin(x * 22) * 0.028 * down - down * 0.2)
        }
        cloth.computeVertexNormals()
        const sheet = new THREE.Mesh(cloth, new THREE.MeshLambertMaterial({ color: dress.cape, side: THREE.DoubleSide }))
        sheet.rotation.y = Math.PI / 2 // across the shoulders, seen from the side
        sheet.position.y = -0.63
        cape = new THREE.Group()
        cape.add(sheet)
        attach(cape, d('Spine2')!, new THREE.Quaternion(), new THREE.Vector3(-0.17 - (dress.full - 1) * 0.1, 0.17, 0))
        items.push(cape)
      }
      let head: THREE.Group | undefined
      if (dress.head === 'spiked') head = this.crown
      else if (dress.head !== 'none') {
        head = headgear(dress)
        attach(head, d('Head')!, new THREE.Quaternion(), new THREE.Vector3(0, dress.head === 'mitre' ? 0.22 : 0.2, 0))
      }
      this.wardrobe.push({ robe, cape, head, items })
    }
    this.wear(0)
    this.root.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true })
  }

  /** The turned body, fitted to the skeleton as it stands at rest; the soldier's arm band goes. */
  private carve(d: (n: string) => THREE.Object3D | undefined, look: Appearance) {
    this.root.updateMatrixWorld(true)
    this.body.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry instanceof THREE.TorusGeometry) o.visible = false })
    this.carving = carveBody(look.side, look.scale, (n) => wpos(d(n)!), (mesh, name) => d(name)!.attach(mesh))
  }

  /** Change into outfit `i`; `bare` leaves the head uncovered. */
  wear(i: number, bare = false) {
    const on = this.wardrobe[i]
    if (!on) return
    this.wardrobe.forEach((w) => { for (const x of w.items) x.visible = w === on; if (w.head) w.head.visible = false })
    if (on.head) on.head.visible = !bare
    this.robe = on.robe
    this.cape = on.cape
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
    // A thrust points the weapon where it is told (the actor faces +X here); otherwise the hand decides.
    if (this.weapon.parent === this.weaponHome.parent) {
      if (this.aim) this.weapon.quaternion.copy(wquat(this.weapon.parent).invert().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.atan2(this.aim[1], this.aim[0]))))
      else this.weapon.quaternion.copy(this.weaponHome.quaternion)
    }
    // Cloth hangs with gravity however the body bends.
    if (this.cape) this.cape.quaternion.copy(wquat(this.cape.parent!).invert())
    this.root.parent = parent; this.root.position.copy(pos); this.root.quaternion.copy(quat)
    this.root.updateMatrixWorld(true)
    this.drape()
  }

  private drape() {
    if (!this.robe) return
    this.root.updateMatrixWorld(true)
    const at = (n: string) => this.root.worldToLocal(wpos(this.bone(n)!))
    const pair = (n: string): [THREE.Vector3, THREE.Vector3] => [at(`L ${n}`), at(`R ${n}`)]
    this.robe.drape({ neck: at('Neck'), chest: at('Spine2'), waist: at('Spine'), hips: pair('Thigh'), knees: pair('Calf'), ankles: pair('Foot'), shoulders: pair('UpperArm') }, this.look.scale)
  }

  pose(pose: Pose) {
    const name = CLIP[pose.act], d = this.actions.get(name)!.getClip().duration
    let at: number
    if (pose.act === 'walk' || pose.act === 'guard' || pose.act === 'dazed') at = pose.p % d
    else if (pose.act === 'kneel') at = 0.4 // one frame: down on a knee, hands still
    else if (pose.after === undefined) at = pose.p * d
    else {
      const swing = SWING[pose.act as Strike]
      const hit = this.hitAt[pose.act] ?? 0.5, from = swing?.from ?? 0, end = swing?.end ?? 1
      at = (pose.after > 0 ? hit + (end - hit) * pose.after : from + (hit - from) * pose.p) * d
    }
    const w = Math.max(0, Math.min(1, pose.mix))
    const rest = pose.limp ? 'Idle_Loop' : 'Sword_Idle'
    const base = this.actions.get(rest)!.getClip().duration
    this.aim = pose.aim
    this.set(pose.act === 'guard' || pose.act === 'dazed' ? [[name, at, 1]] : [[rest, (at % base), 1 - w], [name, at, w]])
  }

  // The soldiers' poses, for the 2D sprites.
  private shot(name: string, p: number, from = 'Sword_Idle', mix = 1) {
    const d = this.actions.get(name)!.getClip().duration
    this.aim = this.firearm && name === 'Pistol_Shoot' ? [1, 0] : undefined // keep a gun level
    this.set([[from, 0, 1 - mix], [name, p * d, mix]])
  }
  walk(progress: number) { this.shot('Walk_Loop', ((progress * 2.4) / this.actions.get('Walk_Loop')!.getClip().duration) % 1) }
  cower() { this.shot('Idle_Loop', 0) }
  attack(p: number) { this.shot(this.firearm ? 'Pistol_Shoot' : SOLDIER_ATTACK[this.look.weapon], p, 'Sword_Idle', Math.min(1, p * 8)) }
  die(p: number) { this.shot('Death01', p, 'Idle_Loop', Math.min(1, p * 5)) }
  kneel(p: number) {
    const d = this.actions.get('Fixing_Kneeling')!.getClip().duration
    this.shot('Fixing_Kneeling', 0.4 / d, 'Idle_Loop', p * p * (3 - 2 * p))
  }

  bounds(box: THREE.Box3) {
    if (!this.weapon.visible) return
    this.weapon.updateWorldMatrix(true, true)
    box.expandByObject(this.weapon)
  }

  point(at: BodyPoint) {
    return wpos(this.bone(POINT[at])!)
  }

  arm(id?: WeaponId) {
    if (id === this.armed) return
    this.armed = id
    let next = id ? this.arsenal.get(id) : this.own
    if (!next) {
      const built = buildArm(id!)
      built.group.position.copy(this.weaponHome.position)
      built.group.quaternion.copy(this.weaponHome.quaternion)
      // The king's own weapon may be drawn larger than life; these are built to size.
      built.group.scale.copy(this.weaponHome.scale).divide(this.ownStretch)
      next = built
      this.arsenal.set(id!, next)
    }
    this.weapon.removeFromParent()
    this.weapon = next.group
    this.weapon.visible = true
    this.weaponHome.parent.add(this.weapon)
    this.weapon.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true })
    this.weapon.add(this.tip)
    this.tip.position.x = next.reach
  }

  holding(shown: boolean) { this.weapon.visible = shown }

  /** Turn a bone about the world axes, on top of its pose. Posing starts afresh each frame. */
  private turn(name: string, x: number, y: number, z: number) {
    const bone = this.bone(name)
    if (!bone) return
    bone.quaternion.copy(wquat(bone.parent!).invert().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)).multiply(wquat(bone))))
    bone.updateWorldMatrix(false, true)
  }

  sway(along: number, across: number, buckle: number, plant: number) {
    this.root.updateMatrixWorld(true)
    const f = Math.sign(this.forward())
    const facing = wquat(this.root)
    // Where the ankles must end up: rooted where they stand, or wherever the pose has them.
    const legs = (['L', 'R'] as const).map((s, i) => {
      const foot = this.bone(`${s} Foot`)!, planted = this.stance[i]!
      return {
        s,
        to: wpos(foot).lerp(this.root.localToWorld(planted.at.clone()), plant),
        flat: wquat(foot).slerp(facing.clone().multiply(planted.turn), plant),
      }
    })
    // The hips go first: over one foot and then the other, sagging, one side dropping.
    const hips = this.pelvis.dst
    const at = wpos(hips)
    at.x += along * 0.2 * plant
    at.z += across * 0.2 * plant
    at.y -= (0.035 + buckle * 0.24 + Math.abs(along) * 0.05) * plant
    hips.position.copy(hips.parent!.worldToLocal(at))
    hips.updateWorldMatrix(false, true)
    this.turn('Pelvis', across * 0.45 * plant, along * 0.3 * plant, -along * 0.25 * plant)
    // Trunk and head follow late and loose, like something hung on strings.
    this.turn('Spine', across * 0.7, 0, -along * 0.7 - f * buckle * 0.25)
    this.turn('Spine2', across * 0.6, 0, -along * 0.5)
    this.turn('Neck', across * 0.9, 0, -along * 0.7 - f * 0.25)
    this.turn('Head', across * 1.3, 0, -along * 0.9 - f * 0.45)
    // Dead arms swing against the body.
    for (const [side, out] of [['L', 1], ['R', -1]] as const) {
      this.turn(`${side} UpperArm`, -across * 1.1 + out * f * 0.1, 0, along * 1.4 + f * buckle * 0.5)
      this.turn(`${side} Forearm`, -across * 0.5, 0, along * 0.6 + f * 0.2)
    }
    // Last, the legs: on this skeleton they hang off the spine, so they are solved after it has moved.
    for (const l of legs) {
      const thigh = this.bone(`${l.s} Thigh`)!, calf = this.bone(`${l.s} Calf`)!, foot = this.bone(`${l.s} Foot`)!
      const hip = wpos(thigh), knee = wpos(calf), ankle = wpos(foot)
      const upper = knee.distanceTo(hip), lower = ankle.distanceTo(knee)
      const reach = l.to.clone().sub(hip)
      const d = Math.max(Math.abs(upper - lower) + 1e-3, Math.min(upper + lower - 1e-3, reach.length()))
      const dir = reach.normalize()
      const bend = new THREE.Vector3(f, 0, (l.s === 'L' ? -f : f) * 0.12) // knees break forwards, a little apart
      bend.addScaledVector(dir, -bend.dot(dir)).normalize()
      const cos = Math.max(-1, Math.min(1, (upper * upper + d * d - lower * lower) / (2 * upper * d)))
      const want = hip.clone().addScaledVector(dir, upper * cos).addScaledVector(bend, upper * Math.sqrt(1 - cos * cos))
      // With the pose in charge of the legs there is nothing to solve.
      if (plant > 0) {
        this.point_(thigh, calf, want.sub(hip))
        this.point_(calf, foot, l.to.clone().sub(wpos(calf)))
        foot.quaternion.copy(wquat(foot.parent!).invert().multiply(l.flat))
        foot.updateWorldMatrix(false, true)
      }
    }
    this.drape()
  }

  /** Swing `bone` so that `child` lies along `dir`. */
  private point_(bone: THREE.Object3D, child: THREE.Object3D, dir: THREE.Vector3) {
    const have = wpos(child).sub(wpos(bone)).normalize()
    const q = new THREE.Quaternion().setFromUnitVectors(have, dir.clone().normalize()).multiply(wquat(bone))
    bone.quaternion.copy(wquat(bone.parent!).invert().multiply(q))
    bone.updateWorldMatrix(false, true)
  }

  dance(weapon: WeaponId | undefined, s: number, amount: number) {
    const step = stepAt(weapon, s)
    const f = Math.sign(this.forward())
    this.root.position.y += step.hop * amount
    this.root.rotation.y += step.turn * amount
    this.root.updateMatrixWorld(true)
    this.turn('Spine2', step.sway * amount, 0, step.sway * 0.4 * amount)
    this.turn('Head', -step.sway * 1.2 * amount, 0, 0)
    this.arms(step.right, step.left, amount)
  }

  /** Put the arms along these directions ([forward, up, out to that side], upper arm then forearm). */
  arms(right: readonly (readonly number[])[], left: readonly (readonly number[])[], amount: number) {
    this.root.updateMatrixWorld(true)
    const facing = wquat(this.root)
    const ahead = new THREE.Vector3(1, 0, 0).applyQuaternion(facing)
    for (const [side, dirs, out] of [['R', right, 1], ['L', left, -1]] as const) {
      const across = new THREE.Vector3(0, 0, out).applyQuaternion(facing)
      const chain = [[`${side} UpperArm`, `${side} Forearm`], [`${side} Forearm`, `${side} Hand`]] as const
      chain.forEach(([name, child], i) => {
        const bone = this.bone(name)!, [forward, up, outward] = dirs[i]!
        const now = wpos(this.bone(child)!).sub(wpos(bone)).normalize()
        const want = ahead.clone().multiplyScalar(forward!).addScaledVector(across, outward!)
        want.y += up!
        this.point_(bone, this.bone(child)!, now.lerp(want.normalize(), amount))
      })
    }
    this.drape()
  }

  /** Lower onto a seat whose top is at height `seat`, feet planted a little ahead. */
  sit(amount: number, seat: number) {
    this.root.updateMatrixWorld(true)
    const facing = wquat(this.root)
    const ahead = new THREE.Vector3(1, 0, 0).applyQuaternion(facing)
    const floor = this.root.position.y
    const legs = (['L', 'R'] as const).map((s, i) => ({
      s,
      to: this.root.localToWorld(this.stance[i]!.at.clone()).addScaledVector(ahead, 0.32 * amount),
      flat: facing.clone().multiply(this.stance[i]!.turn),
    }))
    for (const l of legs) l.to.y = Math.max(l.to.y, floor)
    const hips = this.pelvis.dst
    const at = wpos(hips)
    at.y = at.y + (seat + 0.16 - at.y) * amount
    at.addScaledVector(ahead, -0.14 * amount)
    hips.position.copy(hips.parent!.worldToLocal(at))
    hips.updateWorldMatrix(false, true)
    const knee = ahead.clone(); knee.y = 0.7
    for (const l of legs) {
      const thigh = this.bone(`${l.s} Thigh`)!, calf = this.bone(`${l.s} Calf`)!, foot = this.bone(`${l.s} Foot`)!
      const hip = wpos(thigh), mid = wpos(calf)
      const upper = mid.distanceTo(hip), lower = wpos(foot).distanceTo(mid)
      const reach = l.to.clone().sub(hip)
      const d = Math.max(Math.abs(upper - lower) + 1e-3, Math.min(upper + lower - 1e-3, reach.length()))
      const dir = reach.normalize()
      const bend = knee.clone().addScaledVector(dir, -knee.dot(dir)).normalize()
      const cos = Math.max(-1, Math.min(1, (upper * upper + d * d - lower * lower) / (2 * upper * d)))
      const want = hip.clone().addScaledVector(dir, upper * cos).addScaledVector(bend, upper * Math.sqrt(1 - cos * cos))
      this.point_(thigh, calf, want.sub(hip))
      this.point_(calf, foot, l.to.clone().sub(wpos(calf)))
      foot.quaternion.copy(wquat(foot.parent!).invert().multiply(l.flat))
      foot.updateWorldMatrix(false, true)
    }
    this.drape()
  }

  coil(amount: number) {
    this.root.updateMatrixWorld(true)
    const f = Math.sign(this.forward())
    this.turn('Spine', 0, -f * 0.3 * amount, f * 0.15 * amount)
    this.turn('Spine2', 0, -f * 0.4 * amount, f * 0.2 * amount)
    this.turn('R UpperArm', 0, -f * 0.5 * amount, -f * 0.7 * amount)
    this.turn('L UpperArm', 0, 0, f * 0.6 * amount)
    this.turn('Head', 0, f * 0.55 * amount, 0) // eyes stay on the target
    this.drape()
  }

  joints(): V[] {
    this.root.updateMatrixWorld(true)
    const at = (n: string) => wpos(this.bone(n)!)
    const neck = at('Neck'), head = at('Head')
    const top = head.clone().add(head.clone().sub(neck).normalize().multiplyScalar(0.17))
    const arm = (s: string) => [at(`${s} UpperArm`), at(`${s} Forearm`), at(`${s} Hand`)]
    const leg = (s: string) => [at(`${s} Thigh`), at(`${s} Calf`), at(`${s} Foot`)]
    return [at('Pelvis'), at('Spine2'), neck, top, ...arm('L'), ...arm('R'), ...leg('L'), ...leg('R')].map((v) => [v.x, v.y, v.z] as V)
  }

  flop(to: V[]) {
    const now = this.joints().map((j) => new THREE.Vector3(...j)), want = to.map((j) => new THREE.Vector3(...j))
    // Which way the trunk is turned: up the spine, and across from left to right.
    const trunk = (j: THREE.Vector3[]) => {
      const up = j[2]!.clone().sub(j[0]!).normalize()
      const across = j[7]!.clone().add(j[13]!).sub(j[4]!).sub(j[10]!)
      across.addScaledVector(up, -across.dot(up)).normalize()
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, across.clone().cross(up)))
    }
    const hips = this.bone('Pelvis')!
    const turned = trunk(want).multiply(trunk(now).invert()).multiply(wquat(hips))
    hips.quaternion.copy(wquat(hips.parent!).invert().multiply(turned))
    hips.position.copy(hips.parent!.worldToLocal(want[0]!.clone()))
    hips.updateWorldMatrix(false, true)
    const aim = (name: string, child: string, dir: THREE.Vector3) => {
      const bone = this.bone(name)!
      const have = wpos(this.bone(child)!).sub(wpos(bone)).normalize()
      const q = new THREE.Quaternion().setFromUnitVectors(have, dir.clone().normalize()).multiply(wquat(bone))
      bone.quaternion.copy(wquat(bone.parent!).invert().multiply(q))
      bone.updateWorldMatrix(false, true)
    }
    const to_ = (a: number, b: number) => want[b]!.clone().sub(want[a]!)
    aim('Spine', 'Neck', to_(0, 2))
    aim('Neck', 'Head', to_(2, 3))
    for (const [s, i] of [['L', 4], ['R', 7]] as const) {
      aim(`${s} UpperArm`, `${s} Forearm`, to_(i, i + 1))
      aim(`${s} Forearm`, `${s} Hand`, to_(i + 1, i + 2))
      aim(`${s} Thigh`, `${s} Calf`, to_(i + 6, i + 7))
      aim(`${s} Calf`, `${s} Foot`, to_(i + 7, i + 8))
    }
    if (this.cape) this.cape.quaternion.copy(wquat(this.cape.parent!).invert())
    this.drape()
  }

  /** +1 if facing +X, -1 if turned round. */
  private forward() { return new THREE.Vector3(1, 0, 0).applyQuaternion(wquat(this.root)).x }

  tint(color: number, amount: number) {
    if (!this.shades) {
      if (!amount) return
      const found: NonNullable<Human['shades']> = []
      // The weapon hangs off a hand bone, but it is not part of the body.
      const armoury = new Set<THREE.Object3D>()
      for (const g of [this.own, ...this.arsenal.values()]) g.group.traverse((o) => armoury.add(o))
      for (const worn of [this.body, this.robe?.group]) worn?.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || armoury.has(o)) return
        for (const mat of [o.material].flat() as THREE.MeshLambertMaterial[]) found.push({ mat, base: mat.color.clone(), glow: mat.emissive.clone() })
      })
      this.shades = found
    }
    const to = new THREE.Color(color)
    for (const s of this.shades) {
      s.mat.color.copy(s.base).lerp(to, amount)
      s.mat.emissive.copy(s.glow).lerp(to, amount * 0.35)
    }
  }

  /** Bake the triangles that move with a bone (and its children) into a loose object. */
  cut(part: Part) {
    const joint = this.bone(CUT_AT[part])!
    const under = new Set<THREE.Object3D>()
    joint.traverse((o) => under.add(o))
    const origin = wpos(joint)
    const piece = new THREE.Group()
    piece.position.copy(origin)
    this.root.updateMatrixWorld(true)
    const v = new THREE.Vector3()
    this.body.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return
      const g = o.geometry as THREE.BufferGeometry
      const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), pos = g.getAttribute('position'), uv = g.getAttribute('uv')
      const moves = (i: number) => {
        let best = 0, weight = -1
        for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > weight) { weight = sw.getComponent(i, k); best = si.getComponent(i, k) }
        return under.has(o.skeleton.bones[best]!)
      }
      const count = g.index ? g.index.count : pos.count
      const vertex = (i: number) => (g.index ? g.index.getX(i) : i)
      const materials = [o.material].flat()
      for (const group of g.groups.length ? g.groups : [{ start: 0, count, materialIndex: 0 }]) {
        const material = materials[group.materialIndex ?? 0]!
        if (!material.visible) continue
        const points: number[] = [], uvs: number[] = []
        for (let i = group.start; i + 2 < Math.min(group.start + group.count, count); i += 3) {
          const tri = [vertex(i), vertex(i + 1), vertex(i + 2)]
          if (!tri.every(moves)) continue
          for (const j of tri) {
            o.applyBoneTransform(j, v.fromBufferAttribute(pos, j)).applyMatrix4(o.matrixWorld).sub(origin)
            points.push(v.x, v.y, v.z)
            if (uv) uvs.push(uv.getX(j), uv.getY(j))
          }
        }
        if (!points.length) continue
        const geo = new THREE.BufferGeometry()
        geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
        if (uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
        geo.computeVertexNormals()
        const copy = material.clone() as THREE.MeshLambertMaterial
        copy.onBeforeCompile = material.onBeforeCompile // clone() leaves the recolouring behind
        copy.customProgramCacheKey = material.customProgramCacheKey
        copy.side = THREE.DoubleSide
        piece.add(new THREE.Mesh(geo, copy))
      }
    })
    for (const c of this.carving) {
      if (!under.has(this.bone(c.bone)!)) continue
      c.mesh.updateWorldMatrix(true, false)
      const copy = c.mesh.clone()
      c.mesh.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale)
      copy.position.sub(origin)
      piece.add(copy)
    }
    if (part !== 'arm' && this.crown) {
      const crown = this.crown.clone()
      this.crown.updateWorldMatrix(true, false)
      this.crown.matrixWorld.decompose(crown.position, crown.quaternion, crown.scale)
      crown.position.sub(origin)
      piece.add(crown)
    }
    if (part === 'arm') { // remember where the weapon sat, so it can ride on the loose arm
      this.weapon.updateWorldMatrix(true, false)
      this.weapon.matrixWorld.decompose(this.armGrip.position, this.armGrip.quaternion, this.armGrip.scale)
      this.armGrip.position.sub(origin)
    }
    this.loose[part] = piece
    return piece
  }

  setCut(part: Part, gone: boolean) {
    if (!!this.gone[part] === gone) return
    this.gone[part] = gone
    this.bone(CUT_AT[part])!.scale.setScalar(gone ? 0.001 : 1)
    if (part !== 'arm') return
    const w = this.weapon, piece = this.loose.arm
    const to = gone && piece ? { parent: piece as THREE.Object3D, ...this.armGrip } : this.weaponHome
    to.parent.add(w)
    w.position.copy(to.position); w.quaternion.copy(to.quaternion); w.scale.copy(to.scale)
  }

  dispose() { this.mixer.stopAllAction() }
}
