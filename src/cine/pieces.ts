// The chess pieces themselves, turned from ivory and walnut. Used by the endings and the titles.
// Shapes and grain are made here in code; there is nothing to download.
import * as THREE from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Color, PieceType } from '../core/types'

/** Turned outlines: [radius, height] from the foot up, in squares. */
export const PROFILE: Record<PieceType, [number, number][]> = {
  p: [[0, 0], [0.27, 0], [0.29, 0.04], [0.27, 0.08], [0.19, 0.11], [0.15, 0.16], [0.09, 0.34], [0.18, 0.37], [0.17, 0.4], [0.08, 0.42], [0.12, 0.45], [0.145, 0.52], [0.12, 0.59], [0.06, 0.63], [0, 0.64]],
  r: [[0, 0], [0.31, 0], [0.33, 0.045], [0.31, 0.09], [0.22, 0.12], [0.18, 0.18], [0.16, 0.46], [0.25, 0.51], [0.26, 0.64], [0.19, 0.64], [0.19, 0.6], [0, 0.6]],
  n: [[0, 0], [0.3, 0], [0.32, 0.045], [0.3, 0.09], [0.22, 0.12], [0.2, 0.17], [0.17, 0.2], [0, 0.2]],
  b: [[0, 0], [0.3, 0], [0.32, 0.045], [0.3, 0.09], [0.2, 0.12], [0.14, 0.18], [0.085, 0.47], [0.18, 0.52], [0.17, 0.55], [0.09, 0.57], [0.14, 0.64], [0.15, 0.7], [0.11, 0.78], [0.04, 0.85], [0.06, 0.89], [0.03, 0.93], [0, 0.93]],
  q: [[0, 0], [0.33, 0], [0.35, 0.05], [0.33, 0.1], [0.22, 0.13], [0.16, 0.2], [0.095, 0.62], [0.2, 0.66], [0.18, 0.69], [0.12, 0.72], [0.15, 0.78], [0.23, 0.93], [0.16, 0.9], [0.07, 0.92], [0.07, 0.97], [0.04, 1], [0, 1]],
  k: [[0, 0], [0.33, 0], [0.35, 0.05], [0.33, 0.1], [0.22, 0.13], [0.17, 0.2], [0.115, 0.63], [0.22, 0.68], [0.2, 0.72], [0.13, 0.75], [0.15, 0.8], [0.19, 0.93], [0.11, 0.96], [0.05, 0.99], [0, 0.99]],
}
export const HEIGHT: Record<PieceType, number> = { p: 0.64, n: 0.86, b: 0.93, r: 0.72, q: 1, k: 1.2 }
export const RADIUS: Record<PieceType, number> = { p: 0.29, n: 0.32, b: 0.32, r: 0.33, q: 0.35, k: 0.35 }

export const points = (profile: [number, number][]) => profile.map(([r, y]) => new THREE.Vector2(r, y))
/** Spin an outline, keeping its turned edges crisp. */
export const turn = (profile: [number, number][], segments = 40, from = 0, angle = Math.PI * 2) =>
  toCreasedNormals(new THREE.LatheGeometry(points(profile), segments, from, angle), Math.PI / 5)

function extrude(outline: [number, number][], depth: number) {
  const shape = new THREE.Shape(points(outline))
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 4 })
  geo.translate(0, 0, -depth / 2)
  return geo
}
/** A horse's head and neck in profile, nose towards +x. */
const HORSE: [number, number][] = [
  [-0.17, 0.18], [0.16, 0.18], [0.14, 0.3], [0.05, 0.45], [0.09, 0.52], [0.24, 0.47], [0.29, 0.53], [0.27, 0.62], [0.12, 0.74], [0.05, 0.8],
  [0.02, 0.89], [-0.04, 0.8], [-0.13, 0.75], [-0.19, 0.62], [-0.2, 0.42],
]

export function carve(type: PieceType, color: Color, shapes: Map<string, THREE.BufferGeometry>, mat: THREE.Material) {
  const made = (key: string, make: () => THREE.BufferGeometry) => shapes.get(key) ?? shapes.set(key, make()).get(key)!
  const group = new THREE.Group()
  const add = (geo: THREE.BufferGeometry, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = m.receiveShadow = true
    group.add(m)
    return m
  }
  add(made(type, () => turn(PROFILE[type])))
  if (type === 'n') add(made('horse', () => extrude(HORSE, 0.13))).rotation.y = color === 'w' ? 0 : Math.PI
  if (type === 'r') for (let i = 0; i < 5; i++) { // battlements
    const a = (i / 5) * Math.PI * 2
    add(made('merlon', () => new THREE.BoxGeometry(0.07, 0.1, 0.14)), Math.cos(a) * 0.222, 0.68, Math.sin(a) * 0.222).rotation.y = -a
  }
  if (type === 'k') {
    add(made('post', () => new THREE.BoxGeometry(0.055, 0.22, 0.055)), 0, 1.09)
    add(made('arm', () => new THREE.BoxGeometry(0.055, 0.055, 0.18)), 0, 1.12)
  }
  return group
}

const grains = new Map<Color, THREE.CanvasTexture>()
/** Grain running along the turning: faint on ivory, soft streaks on walnut. */
function grain(side: Color) {
  let t = grains.get(side)
  if (t) return t
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  let n = side === 'w' ? 7 : 11
  const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647
  g.fillStyle = side === 'w' ? '#efe4c9' : '#53301c'
  g.fillRect(0, 0, 256, 256)
  const inks = side === 'w' ? ['#d9c79c', '#f8f1de', '#cdb888'] : ['#341b0e', '#6e4023', '#40230f', '#744626']
  for (let i = 0; i < (side === 'w' ? 80 : 75); i++) {
    g.strokeStyle = inks[Math.floor(rnd() * inks.length)]!
    g.globalAlpha = side === 'w' ? 0.2 + rnd() * 0.25 : 0.18 + rnd() * 0.27
    g.lineWidth = 0.6 + rnd() * (side === 'w' ? 2 : 4)
    const x = rnd() * 256, sway = 3 + rnd() * 9, phase = rnd() * 6
    g.beginPath()
    for (let y = 0; y <= 256; y += 16) g.lineTo(x + Math.sin(phase + (y / 256) * Math.PI * 2) * sway, y)
    g.stroke()
  }
  t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  grains.set(side, t)
  return t
}

/** Polished ivory or walnut. */
export const wood = (side: Color) =>
  new THREE.MeshPhysicalMaterial({ map: grain(side), roughness: side === 'w' ? 0.38 : 0.34, clearcoat: 0.6, clearcoatRoughness: 0.25, side: THREE.DoubleSide })
/** Freshly broken wood: pale and dull. */
export const heartwood = (side: Color) => new THREE.MeshStandardMaterial({ color: side === 'w' ? 0xd9c499 : 0x9a6a40, roughness: 0.9, side: THREE.DoubleSide })
