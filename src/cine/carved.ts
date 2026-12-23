// The "carved" look: the fighters are chess pieces come to life, turned from ivory and walnut with
// brass collars and ball joints, hung on the same skeleton as the realistic bodies so every move still
// works. Shapes and grain are made here in code; there is nothing to download.
import * as THREE from 'three'
import type { Color } from '../core/types'

export const WOOD: Record<Color, { base: number; chips: number[] }> = {
  w: { base: 0xe9ddc0, chips: [0xf2e8cf, 0xd8c8a0, 0xbfa977] },
  b: { base: 0x4a2a18, chips: [0x6b3f22, 0x4a2a18, 0x8a5a34] },
}
export const BRASS = 0xc9992e

const made = new Map<Color, THREE.CanvasTexture>()
/** Grain running along the turning: long soft streaks on walnut, faint ones on ivory. */
export function grain(side: Color) {
  let t = made.get(side)
  if (t) return t
  const c = document.createElement('canvas')
  c.width = 256; c.height = 256
  const g = c.getContext('2d')!
  let n = side === 'w' ? 7 : 11
  const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647
  g.fillStyle = side === 'w' ? '#eee3c8' : '#53301c'
  g.fillRect(0, 0, 256, 256)
  const inks = side === 'w' ? ['#d9c79c', '#f8f1de', '#cdb888'] : ['#341b0e', '#6e4023', '#40230f', '#744626']
  for (let i = 0; i < (side === 'w' ? 90 : 75); i++) {
    g.strokeStyle = inks[Math.floor(rnd() * inks.length)]!
    g.globalAlpha = side === 'w' ? 0.25 + rnd() * 0.25 : 0.18 + rnd() * 0.27
    g.lineWidth = 0.6 + rnd() * (side === 'w' ? 2 : 4)
    const x = rnd() * 256, sway = 3 + rnd() * 9, phase = rnd() * 6
    g.beginPath()
    for (let y = 0; y <= 256; y += 16) g.lineTo(x + Math.sin(phase + (y / 256) * Math.PI * 2) * sway, y)
    g.stroke()
  }
  t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  made.set(side, t)
  return t
}

export const wood = (side: Color) =>
  new THREE.MeshStandardMaterial({ map: grain(side), roughness: side === 'w' ? 0.42 : 0.33, metalness: 0.04, emissive: side === 'w' ? 0x14100a : 0x120804, side: THREE.DoubleSide })
export const brass = () => new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.3, metalness: 0.55, emissive: 0x2a1c00 })

/** A spindle from y = 0 to y = `length`: [how far along, radius] pairs spun about the axis. */
function turned(profile: [number, number][], length: number) {
  return new THREE.LatheGeometry(profile.map(([at, r]) => new THREE.Vector2(r, at * length)), 24)
}
const LIMB = (from: number, to: number): [number, number][] => [[0, 0], [0.02, from * 0.85], [0.12, from], [0.45, (from + to) / 2 + 0.008], [0.86, to], [0.9, to * 1.25], [0.94, to * 1.25], [0.98, to * 0.8], [1, 0]]

export interface Piece { mesh: THREE.Mesh; bone: string }

/**
 * Build the body in world space around the skeleton at rest. `at` gives a joint's position and `hang`
 * fixes a mesh, already placed in the world, to a bone.
 */
export function carveBody(side: Color, size: number, at: (bone: string) => THREE.Vector3, hang: (mesh: THREE.Mesh, bone: string) => void): Piece[] {
  const stock = wood(side), gilt = brass()
  const pieces: Piece[] = []
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, bone: string, place: (m: THREE.Mesh) => void) => {
    const mesh = new THREE.Mesh(geo, mat)
    place(mesh)
    mesh.castShadow = true
    hang(mesh, bone)
    pieces.push({ mesh, bone })
  }
  const up = new THREE.Vector3(0, 1, 0)
  /** A spindle from one joint to the next, carried by the first. */
  const span = (bone: string, to: THREE.Vector3, profile: [number, number][], mat: THREE.Material = stock) => {
    const from = at(bone), along = to.clone().sub(from), length = along.length()
    add(turned(profile.map(([p, r]) => [p, r * size]), length), mat, bone, (m) => { m.position.copy(from); m.quaternion.setFromUnitVectors(up, along.normalize()) })
  }
  const ball = (bone: string, r: number, mat: THREE.Material = gilt) =>
    add(new THREE.SphereGeometry(r * size, 18, 14), mat, bone, (m) => m.position.copy(at(bone)))

  span('Spine', at('Spine2'), [[0, 0.1], [0.15, 0.125], [0.5, 0.11], [0.85, 0.118], [1, 0.135]])
  span('Spine2', at('Neck'), [[0, 0.135], [0.35, 0.172], [0.65, 0.165], [0.86, 0.1], [0.94, 0.058], [1, 0.05]])
  span('Pelvis', at('Spine'), [[-0.9, 0], [-0.75, 0.1], [0, 0.12], [1, 0.1]])
  // The flared foot of a chess piece, worn round the hips where a gown would be: short, so the legs read.
  const hips = at('Pelvis')
  add(turned([[0, 0.205], [0.08, 0.212], [0.16, 0.18], [0.45, 0.14], [0.75, 0.118], [1, 0.1]].map(([p, r]) => [p!, r! * size]), 0.25 * size), stock, 'Pelvis', (m) => m.position.set(hips.x, hips.y - 0.17 * size, hips.z))
  add(new THREE.TorusGeometry(0.208 * size, 0.014 * size, 10, 32), gilt, 'Pelvis', (m) => { m.position.set(hips.x, hips.y - 0.155 * size, hips.z); m.rotation.x = Math.PI / 2 })
  const neck = at('Neck'), head = at('Head')
  span('Neck', head, [[0, 0.05], [0.5, 0.042], [1, 0.05]])
  // The head of a turned king: collar, swelling bulb, flat top to carry the crown.
  const tall = 0.27 * size, lean = head.clone().sub(neck).normalize()
  add(turned([[0, 0.04], [0.04, 0.092], [0.11, 0.094], [0.15, 0.06], [0.28, 0.088], [0.55, 0.125], [0.8, 0.108], [0.93, 0.066], [1, 0]].map(([p, r]) => [p!, r! * size]), tall), stock, 'Head', (m) => { m.position.copy(head).addScaledVector(lean, -0.02 * size); m.quaternion.setFromUnitVectors(up, lean) })
  add(new THREE.TorusGeometry(0.083 * size, 0.013 * size, 10, 28), gilt, 'Head', (m) => { m.position.copy(head).addScaledVector(lean, 0.003); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), lean) })

  for (const s of ['L', 'R']) {
    ball(`${s} UpperArm`, 0.068)
    span(`${s} UpperArm`, at(`${s} Forearm`), LIMB(0.06, 0.038))
    ball(`${s} Forearm`, 0.041)
    span(`${s} Forearm`, at(`${s} Hand`), LIMB(0.048, 0.03))
    ball(`${s} Hand`, 0.03)
    const knuckle = at(`${s} Finger2`), hand = at(`${s} Hand`)
    span(`${s} Hand`, knuckle.clone().add(knuckle.clone().sub(hand).multiplyScalar(0.85)), [[0, 0.022], [0.35, 0.046], [0.75, 0.042], [1, 0]], stock)
    ball(`${s} Thigh`, 0.078)
    span(`${s} Thigh`, at(`${s} Calf`), LIMB(0.08, 0.05))
    ball(`${s} Calf`, 0.052)
    span(`${s} Calf`, at(`${s} Foot`), LIMB(0.062, 0.036))
    ball(`${s} Foot`, 0.038)
    const toe = at(`${s} Toe0`), ankle = at(`${s} Foot`)
    span(`${s} Foot`, toe.clone().add(toe.clone().sub(ankle).multiplyScalar(0.5)), [[0, 0.04], [0.3, 0.056], [0.75, 0.048], [1, 0]], stock)
  }
  return pieces
}
