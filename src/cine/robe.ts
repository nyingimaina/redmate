// A king's gown, built in code and draped afresh over the body every frame: rings from the neck to
// the hem, each placed round wherever the shoulders, hips, knees and ankles are just now, so it
// follows a sway, a kneel or a fall without legs poking through.
import * as THREE from 'three'

const SEGMENTS = 28
/** Rings from the top down: half-width across, half-depth, and how deep the folds are. */
const RINGS: [wide: number, deep: number, fold: number][] = [
  [0.085, 0.085, 0], [0.215, 0.135, 0], [0.195, 0.155, 0], [0.165, 0.14, 0.004], [0.2, 0.165, 0.01], [0.215, 0.18, 0.022], [0.235, 0.21, 0.036],
]
const HEM = RINGS.length - 1

export interface Frame { neck: THREE.Vector3; chest: THREE.Vector3; waist: THREE.Vector3; hips: [THREE.Vector3, THREE.Vector3]; knees: [THREE.Vector3, THREE.Vector3]; ankles: [THREE.Vector3, THREE.Vector3]; shoulders: [THREE.Vector3, THREE.Vector3] }

export class Robe {
  readonly group = new THREE.Group()
  private cloth: THREE.BufferGeometry
  private trim: THREE.BufferGeometry
  constructor(cloth: number, gold: number, private full = 1) {
    const strip = (rings: number) => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rings * (SEGMENTS + 1) * 3), 3))
      const index: number[] = []
      for (let r = 0; r < rings - 1; r++) for (let i = 0; i < SEGMENTS; i++) {
        const a = r * (SEGMENTS + 1) + i, b = a + SEGMENTS + 1
        index.push(a, b, a + 1, a + 1, b, b + 1)
      }
      g.setIndex(index)
      const uv: number[] = []
      for (let r = 0; r < rings; r++) for (let i = 0; i <= SEGMENTS; i++) uv.push((i / SEGMENTS) * 3, r / Math.max(1, rings - 1))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      return g
    }
    this.cloth = strip(RINGS.length)
    this.trim = strip(2)
    const mesh = (g: THREE.BufferGeometry, color: number, glow: number) => {
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color, emissive: glow, side: THREE.DoubleSide }))
      m.frustumCulled = false
      m.castShadow = true
      this.group.add(m)
    }
    mesh(this.cloth, cloth, 0x000000)
    mesh(this.trim, gold, 0x3a2600)
  }

  /** All points in the space the group sits in; `scale` is the wearer's size. */
  drape(f: Frame, scale: number) {
    const mid = (p: [THREE.Vector3, THREE.Vector3]) => p[0].clone().add(p[1]).multiplyScalar(0.5)
    const hips = mid(f.hips), knees = mid(f.knees)
    // The hem stops short of the ankles, and never goes through the floor.
    const hem = knees.clone().lerp(mid(f.ankles), 0.72)
    hem.y = Math.max(0.03, hem.y)
    const centres = [f.neck, f.chest, f.waist.clone().lerp(f.chest, 0.35), f.waist, hips, knees, hem]
    const across = [f.shoulders, f.shoulders, f.shoulders, f.hips, f.hips, f.knees, f.ankles].map((p) => p[1].clone().sub(p[0]))
    // How far apart the legs are at each of the lower rings: the cloth opens to take them.
    const spread = [0, 0, 0, 0, 0, f.knees[0].distanceTo(f.knees[1]) / 2, f.ankles[0].distanceTo(f.ankles[1]) / 2]

    const at = this.cloth.getAttribute('position') as THREE.BufferAttribute
    const edge = this.trim.getAttribute('position') as THREE.BufferAttribute
    const hipsAcross = across[3]!.clone().setY(0).normalize()
    for (let r = 0; r < RINGS.length; r++) {
      const [wide, deep, fold] = RINGS[r]!
      const up = centres[Math.max(0, r - 1)]!.clone().sub(centres[Math.min(HEM, r + 1)]!).normalize()
      const x = across[r]!.lengthSq() > 1e-6 ? across[r]!.clone() : hipsAcross.clone()
      x.addScaledVector(up, -x.dot(up))
      if (x.lengthSq() < 1e-6) x.copy(hipsAcross)
      x.normalize()
      if (x.dot(hipsAcross) < 0) x.negate() // every ring runs the same way round, or the cloth twists
      const z = x.clone().cross(up).normalize()
      const fuller = r === 0 ? 1 : r === 1 ? 1 + (this.full - 1) * 0.6 : this.full // the collar stays put; the rest swells
      const w = Math.max(wide * scale * fuller, spread[r]! + 0.09 * scale), d = deep * scale * fuller
      for (let i = 0; i <= SEGMENTS; i++) {
        const a = (i / SEGMENTS) * Math.PI * 2
        const ripple = 1 + (Math.cos(a * 9) * fold) / Math.max(wide, 0.05)
        const p = centres[r]!.clone().addScaledVector(x, Math.cos(a) * w * ripple).addScaledVector(z, Math.sin(a) * d * ripple)
        p.y = Math.max(0.02, p.y)
        at.setXYZ(r * (SEGMENTS + 1) + i, p.x, p.y, p.z)
        if (r !== HEM) continue
        // The braid lies along the cloth: from the hem a little way back up its own fold.
        const above = new THREE.Vector3().fromBufferAttribute(at, (r - 1) * (SEGMENTS + 1) + i)
        const lift = (q: THREE.Vector3) => q.sub(centres[r]!).multiplyScalar(1.025).add(centres[r]!)
        const top = lift(p.clone().lerp(above, 0.2)), low = lift(p.clone())
        edge.setXYZ(i, top.x, top.y, top.z)
        edge.setXYZ(SEGMENTS + 1 + i, low.x, low.y, low.z)
      }
    }
    for (const g of [this.cloth, this.trim]) { g.getAttribute('position').needsUpdate = true; g.computeVertexNormals() }
  }
}
