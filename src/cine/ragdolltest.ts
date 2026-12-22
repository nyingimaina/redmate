import { simulate, type V } from './ragdoll'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }

// A man standing at x, facing +x, about 1.7 tall.
const stand = (x: number): V[] => ([
  [0, 0.95, 0], [0, 1.3, 0], [0, 1.5, 0], [0, 1.72, 0],
  [0, 1.42, -0.18], [0, 1.14, -0.22], [0.02, 0.88, -0.24], [0, 1.42, 0.18], [0, 1.14, 0.22], [0.02, 0.88, 0.24],
  [0, 0.92, -0.1], [0.02, 0.5, -0.11], [0, 0.07, -0.11], [0, 0.92, 0.1], [0.02, 0.5, 0.11], [0, 0.07, 0.11],
] as V[]).map(([a, b, c]) => [a + x, b, c])
// Shoved backwards (towards -x), as by a blow from in front.
const shove = (from: V[]): V[] => from.map((j) => [-1.8 * Math.max(0, j[1] - 0.5), 0, j[1] > 1 ? 0.15 : 0])
const onBoard = (x: number, z: number) => x >= -1.4 && x <= 6.6 && Math.abs(z) < 4
const run = (x: number) => simulate({ start: 0, ms: 4000, from: stand(x), velocity: shove(stand(x)), onBoard })

const middle = run(2.5).at(4000)
ok(middle.every((j) => j[1] > 0), 'in the middle of the board he stays on it')
ok(middle[3]![1] < 0.45 && middle[0]![1] < 0.45, 'and ends up lying down')
const edge = run(-0.9).at(4000)
ok(edge.every((j) => j[1] < -1), 'with the edge half a square behind, the weight takes all of him over')
ok(run(-0.9).at(500).some((j) => j[1] > 0), 'not all at once')
const gap = (j: V[], a: number, b: number) => Math.hypot(j[a]![0] - j[b]![0], j[a]![1] - j[b]![1], j[a]![2] - j[b]![2])
const bones: [number, number][] = [[0, 1], [4, 5], [5, 6], [10, 11], [11, 12]]
ok([200, 600, 1200, 4000].every((w) => bones.every(([a, b]) => Math.abs(gap(run(2.5).at(w), a, b) / gap(stand(0), a, b) - 1) < 0.1)), 'bones keep their length')
ok(JSON.stringify(run(-0.9).at(1234)) === JSON.stringify(run(-0.9).at(1234)), 'the same fall every time')
if (failed) process.exit(1)
console.log('RAGDOLL TESTS PASSED')
