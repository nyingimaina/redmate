// The chess pieces themselves, cut from white marble and black stone. Used by the endings and the titles.
// Shapes and veining are made here in code; there is nothing to download.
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

const veins = new Map<Color, THREE.CanvasTexture>()
/** White marble with grey veins, or near-black stone flecked and veined with pale. */
function veining(side: Color) {
  let t = veins.get(side)
  if (t) return t
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  let n = side === 'w' ? 7 : 11
  const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647
  g.fillStyle = side === 'w' ? '#e8e4dc' : '#2b2e35'
  g.fillRect(0, 0, 256, 256)
  const flecks = side === 'w' ? ['#d4d0c8', '#f6f3ec', '#c4c1bb'] : ['#15171b', '#474c56', '#626874']
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = flecks[Math.floor(rnd() * flecks.length)]!
    g.globalAlpha = 0.25 + rnd() * 0.45
    g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2.5, 1 + rnd() * 2.5)
  }
  g.strokeStyle = side === 'w' ? '#8d8a88' : '#aab0bb'
  for (let i = 0; i < 9; i++) { // wandering veins
    g.globalAlpha = 0.18 + rnd() * 0.35
    g.lineWidth = 0.5 + rnd() * 1.8
    let x = rnd() * 256, y = rnd() * 256
    g.beginPath(); g.moveTo(x, y)
    for (let k = 0; k < 14; k++) g.lineTo((x += (rnd() - 0.35) * 26), (y += (rnd() - 0.5) * 30))
    g.stroke()
  }
  t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  veins.set(side, t)
  return t
}

/** Polished marble or black stone. */
export const stone = (side: Color) =>
  new THREE.MeshPhysicalMaterial({ map: veining(side), roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.2, side: THREE.DoubleSide })
/** Freshly broken stone: rough, flat-faceted. */
export const broken = (side: Color) => new THREE.MeshStandardMaterial(side === 'w' ? { map: veining(side), color: 0xf0ede6, roughness: 0.95, flatShading: true } : { color: 0x4c525f, roughness: 0.7, flatShading: true }) // broken dark stone is paler than polished

/** A jagged lump about one unit across each way; the same `seed` gives the same lump. */
export function lump(seed: number) {
  const geo = new THREE.IcosahedronGeometry(1, 0)
  const at = geo.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), y = at.getY(i), z = at.getZ(i)
    // Corners shared between faces move together, so the lump stays closed.
    const h = Math.sin(x * 12.9 + y * 78.2 + z * 37.7 + seed * 4.1) * 43758.5
    const k = 0.62 + (h - Math.floor(h)) * 0.7
    at.setXYZ(i, x * k, y * k, z * k)
  }
  geo.computeVertexNormals()
  return geo
}
