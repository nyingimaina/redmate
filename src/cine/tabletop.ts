// The player's own board, in 3D: the final position as it stands, seen at first exactly as it was on
// screen. The fight line runs along x (White's end to the left), and the board is slid so the beaten
// king's square is where the beaten king stands.
import * as THREE from 'three'
import { boardColors } from '../ui/theme'
import type { BoardState, Color, PieceType, Square } from '../core/types'

export const FOV = 40
const IVORY = 0xf4ead4, EBONY = 0x271a1f

/** Turned-wood outlines: [radius, height] from the foot up, in squares. */
const PROFILE: Record<PieceType, [number, number][]> = {
  p: [[0.28, 0], [0.28, 0.07], [0.15, 0.13], [0.09, 0.34], [0.18, 0.38], [0.08, 0.42], [0.14, 0.52], [0.1, 0.61], [0, 0.64]],
  r: [[0.31, 0], [0.31, 0.08], [0.2, 0.15], [0.17, 0.46], [0.26, 0.52], [0.26, 0.68], [0.17, 0.68], [0.17, 0.62], [0, 0.62]],
  n: [[0.3, 0], [0.3, 0.08], [0.19, 0.15], [0.14, 0.34], [0, 0.34]],
  b: [[0.3, 0], [0.3, 0.08], [0.17, 0.15], [0.09, 0.48], [0.18, 0.54], [0.09, 0.57], [0.15, 0.7], [0.04, 0.84], [0.06, 0.89], [0, 0.92]],
  q: [[0.33, 0], [0.33, 0.09], [0.18, 0.17], [0.1, 0.62], [0.2, 0.67], [0.13, 0.72], [0.23, 0.92], [0.07, 0.89], [0.07, 0.97], [0, 1]],
  k: [[0.33, 0], [0.33, 0.09], [0.19, 0.17], [0.12, 0.64], [0.22, 0.7], [0.13, 0.75], [0.19, 0.93], [0.05, 0.98], [0, 0.98]],
}

export function carve(type: PieceType, color: Color, shapes: Map<PieceType, THREE.BufferGeometry>, mat: THREE.Material) {
  let geo = shapes.get(type)
  if (!geo) shapes.set(type, (geo = new THREE.LatheGeometry(PROFILE[type].map(([r, y]) => new THREE.Vector2(r, y)), 20)))
  const group = new THREE.Group()
  group.add(new THREE.Mesh(geo, mat))
  const box = (w: number, h: number, d: number, x: number, y: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, 0); group.add(m); return m }
  if (type === 'n') { // a horse's head, nose towards the enemy
    const f = color === 'w' ? 1 : -1
    box(0.17, 0.36, 0.17, -0.03 * f, 0.5).rotation.z = -0.25 * f
    box(0.3, 0.16, 0.15, 0.08 * f, 0.66).rotation.z = -0.35 * f
    box(0.05, 0.12, 0.13, -0.08 * f, 0.76)
  }
  if (type === 'k') { box(0.05, 0.22, 0.05, 0, 1.08); box(0.05, 0.05, 0.17, 0, 1.11) }
  return group
}

export class Tabletop {
  readonly group = new THREE.Group()
  private pieces: { obj: THREE.Group; square: Square; color: Color; type: PieceType; home: THREE.Vector3 }[] = []
  private centre = new THREE.Vector3()
  private wood: { mat: THREE.MeshLambertMaterial; base: THREE.Color; glow: THREE.Color }[] = []
  private kingHome: Partial<Record<Color, THREE.Vector3>> = {}

  /** `loser` stands at x = `loserX`; `bottom` is the side nearest the viewer on screen. */
  constructor(board: BoardState, private loser: Color, loserX: number, private bottom: Color) {
    const local = (sq: Square) => new THREE.Vector3(Number(sq[1]) - 4.5, 0, sq.charCodeAt(0) - 97 - 3.5)
    const kingAt = Object.entries(board).find(([, p]) => p.type === 'k' && p.color === loser)?.[0] ?? (loser === 'w' ? 'e1' : 'e8')
    this.centre.set(loserX, 0, 0).sub(local(kingAt))

    const { light: LIGHT, dark: DARK, frame } = boardColors()
    const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.08, 1), new THREE.MeshBasicMaterial({ fog: false, toneMapped: false }), 64)
    const d = new THREE.Object3D()
    for (let i = 0; i < 64; i++) {
      const file = i % 8, rank = Math.floor(i / 8)
      d.position.copy(local(String.fromCharCode(97 + file) + (rank + 1))).add(this.centre).setY(-0.04)
      d.updateMatrix()
      tiles.setMatrixAt(i, d.matrix)
      tiles.setColorAt(i, new THREE.Color((file + rank) % 2 ? LIGHT : DARK))
    }
    this.group.add(tiles)
    const rim = new THREE.Mesh(new THREE.BoxGeometry(8.3, 0.07, 8.3), new THREE.MeshLambertMaterial({ color: frame }))
    rim.position.copy(this.centre).setY(-0.06)
    this.group.add(rim)

    const shapes = new Map<PieceType, THREE.BufferGeometry>()
    const wood = { w: new THREE.MeshLambertMaterial({ color: IVORY, emissive: 0x6a6252 }), b: new THREE.MeshLambertMaterial({ color: EBONY, emissive: 0x1c0a10 }) }
    this.wood = [wood.w, wood.b].map((mat) => ({ mat, base: mat.color.clone(), glow: mat.emissive.clone() }))
    for (const [square, p] of Object.entries(board)) {
      const obj = carve(p.type, p.color, shapes, wood[p.color])
      const home = local(square).add(this.centre)
      obj.position.copy(home)
      if (p.type === 'k') this.kingHome[p.color] = home
      this.group.add(obj)
      this.pieces.push({ obj, square, color: p.color, type: p.type, home })
    }
  }

  get middle() { return this.centre }

  /** Is there board underfoot here? */
  onBoard(x: number, z: number) { return Math.abs(x - this.centre.x) <= 4.15 && Math.abs(z - this.centre.z) <= 4.15 }

  /** Where a king's square is: fighters rise out of it and sink back. */
  square(c: Color) { return this.kingHome[c] }

  /**
   * `rise` 0 = the board as it was, 1 = the kings are up and the others have stepped back.
   * `fallen`: on the way back, the beaten king's piece lies toppled.
   */
  arrange(rise: number, fallen: boolean, gone = false, bare = false) {
    // The watchers step into shadow so the eye stays on the kings.
    for (const w of this.wood) { w.mat.color.copy(w.base).multiplyScalar(1 - 0.55 * rise); w.mat.emissive.copy(w.glow).multiplyScalar(1 - 0.75 * rise) }
    for (const p of this.pieces) {
      const king = p.type === 'k'
      // Kings turn into the fighters.
      p.obj.visible = !king || rise < 0.35 || (fallen && p.color === this.loser && rise < 0.6)
      if (gone && king && fallen && p.color === this.loser) p.obj.visible = false // he went over the side
      p.obj.position.copy(p.home)
      p.obj.rotation.set(0, 0, 0)
      if (king) {
        if (fallen && p.color === this.loser) { p.obj.rotation.x = -1.48; p.obj.position.y = 0.2; p.obj.position.z += 0.4 }
        continue
      }
      // Nothing stands between the camera and the fight: the near half sinks into the board, and
      // anyone close behind steps back. A ceremony has the floor to itself.
      const { x, z } = p.home
      if (z > -0.9 || bare) {
        p.obj.position.y = -1.4 * rise
        p.obj.visible &&= rise < 0.7
      } else if (Math.abs(x) < 2.2 && z > -2.2) p.obj.position.z += (-2.4 - z) * rise
    }
  }

  /** The camera that sees the board exactly as the flat one did. */
  overhead() {
    const height = 4 / Math.tan((FOV / 2) * (Math.PI / 180))
    const pos = this.centre.clone().setY(height)
    const up = new THREE.Vector3(this.bottom === 'w' ? 1 : -1, 0, 0)
    const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, this.centre, up))
    return { pos, quat }
  }
}
