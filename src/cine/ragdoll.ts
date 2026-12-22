// A jointed body falling under gravity (position-based: points joined by rigid bones). It is run once,
// ahead of time, and the recording is played back, so the duel stays a pure function of time.
// The board is the only floor: anything past its edge keeps falling, and drags the rest with it if
// enough of the weight is out there.
export type V = [number, number, number]

/** pelvis, chest, neck, head top, L shoulder/elbow/hand, R shoulder/elbow/hand, L hip/knee/foot, R hip/knee/foot */
export const JOINTS = 16
const MASS = [3, 3, 1, 1.5, 1.2, 0.5, 0.3, 1.2, 0.5, 0.3, 1.5, 1, 0.6, 1.5, 1, 0.6]
const RADIUS = [0.11, 0.12, 0.07, 0.1, 0.08, 0.05, 0.04, 0.08, 0.05, 0.04, 0.09, 0.07, 0.05, 0.09, 0.07, 0.05]
const BONES: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [7, 8], [8, 9], [10, 11], [11, 12], [13, 14], [14, 15],
]
/** Braces that keep the trunk a trunk: hips, shoulders and spine do not fold through one another. */
const BRACES: [number, number][] = [
  [0, 10], [0, 13], [10, 13], [1, 4], [1, 7], [4, 7], [2, 4], [2, 7], [0, 2], [4, 10], [7, 13], [4, 13], [7, 10], [1, 10], [1, 13],
]
/** [a, b, share]: never closer than this share of their starting distance (joints stop before they fold flat). */
const APART: [number, number, number][] = [
  [10, 12, 0.45], [13, 15, 0.45], [4, 6, 0.3], [7, 9, 0.3], [1, 3, 0.9], [0, 3, 0.85], [11, 14, 0.5], [12, 15, 0.5], [3, 4, 0.8], [3, 7, 0.8],
]
const STEP = 1 / 120, FRAME = 1000 / 60, G = 9.8

export interface Fall { start: number; at(w: number): V[] }

export function simulate(o: { start: number; ms: number; from: V[]; velocity: V[]; onBoard: (x: number, z: number) => boolean }): Fall {
  const p = o.from.map((j) => [...j] as V)
  const prev = p.map((j, i) => j.map((c, k) => c - o.velocity[i]![k]! * STEP) as V)
  const length = (a: number, b: number) => Math.hypot(p[a]![0] - p[b]![0], p[a]![1] - p[b]![1], p[a]![2] - p[b]![2])
  const fixed = [...BONES, ...BRACES].map(([a, b]) => ({ a, b, len: length(a, b), min: false }))
  const limits = APART.map(([a, b, share]) => ({ a, b, len: length(a, b) * share, min: true }))
  const joins = [...fixed, ...limits]
  // Which way the body faces at the start: knees must keep bending that way, elbows the other.
  const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
  const facing = () => unit(cross(sub(p[2]!, p[0]!), sub(p[13]!, p[10]!)))
  const hinge = (top: number, mid: number, end: number, way: number, f: V) => {
    const span = sub(p[end]!, p[top]!), rel = sub(p[mid]!, p[top]!)
    const u = dot(rel, span) / (dot(span, span) || 1)
    const bend = dot(sub(rel, [span[0] * u, span[1] * u, span[2] * u]), f) * way
    if (bend >= 0) return
    for (let k = 0; k < 3; k++) { p[mid]![k]! -= f[k]! * way * bend * 0.3; p[top]![k]! += f[k]! * way * bend * 0.08; p[end]![k]! += f[k]! * way * bend * 0.08 }
  }
  const floor = () => {
    for (let i = 0; i < JOINTS; i++) {
      const q = p[i]!, r = RADIUS[i]!
      // Only what is coming down from above lands; what has slipped under the edge stays under.
      if (q[1] < r && prev[i]![1] > r - 0.12 && o.onBoard(q[0], q[2])) {
        q[1] = r
        prev[i]![0] += (q[0] - prev[i]![0]) * 0.25 // drag
        prev[i]![2] += (q[2] - prev[i]![2]) * 0.25
      }
    }
    // Bones rest on the lip of the board too, not just their ends.
    for (const [a, b] of BONES) {
      for (const s of [0.25, 0.5, 0.75]) {
        const A = p[a]!, B = p[b]!
        const x = A[0] + (B[0] - A[0]) * s, y = A[1] + (B[1] - A[1]) * s, z = A[2] + (B[2] - A[2]) * s
        const r = Math.min(RADIUS[a]!, RADIUS[b]!)
        if (y >= r || y < r - 0.14 || !o.onBoard(x, z)) continue
        const lift = (r - y) / (s * s + (1 - s) * (1 - s))
        A[1] += lift * (1 - s)
        B[1] += lift * s
      }
    }
  }

  const frames: V[][] = [p.map((j) => [...j] as V)]
  let t = 0
  for (let f = 1; f <= Math.ceil(o.ms / FRAME); f++) {
    for (; t < (f * FRAME) / 1000; t += STEP) {
      for (let i = 0; i < JOINTS; i++) {
        const q = p[i]!, was = prev[i]!
        const next: V = [q[0] + (q[0] - was[0]) * 0.995, q[1] + (q[1] - was[1]) * 0.995 - G * STEP * STEP, q[2] + (q[2] - was[2]) * 0.995]
        prev[i] = [...q] as V
        p[i] = next
      }
      for (let it = 0; it < 10; it++) {
        for (const j of joins) {
          const A = p[j.a]!, B = p[j.b]!
          const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], d = Math.hypot(dx, dy, dz) || 1e-6
          if (j.min && d >= j.len) continue
          const wa = 1 / MASS[j.a]!, wb = 1 / MASS[j.b]!, k = (d - j.len) / d / (wa + wb)
          A[0] += dx * k * wa; A[1] += dy * k * wa; A[2] += dz * k * wa
          B[0] -= dx * k * wb; B[1] -= dy * k * wb; B[2] -= dz * k * wb
        }
        const fwd = facing()
        hinge(10, 11, 12, 1, fwd); hinge(13, 14, 15, 1, fwd)
        hinge(4, 5, 6, -1, fwd); hinge(7, 8, 9, -1, fwd)
        floor()
      }
    }
    frames.push(p.map((j) => [...j] as V))
  }
  return {
    start: o.start,
    at(w) {
      const u = Math.max(0, Math.min(frames.length - 1, (w - o.start) / FRAME))
      const i = Math.floor(u), k = u - i, a = frames[i]!, b = frames[Math.min(i + 1, frames.length - 1)]!
      return a.map((j, n) => j.map((c, x) => c + (b[n]![x]! - c) * k) as V)
    },
  }
}
