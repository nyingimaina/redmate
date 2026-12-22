import { BEATS, DURATION, frameAt, worldAt } from './director'

let fails = 0
const ok = (c: boolean, m: string) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) fails++ }
const b = { impactAt: 0.62, ranged: false }
const dist = (p: number[], q: number[]) => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!)

let mono = true, last = frameAt(0, b)
for (let t = 16; t <= DURATION; t += 16) {
  const f = frameAt(t, b)
  if (f.world < last.world || f.attack < last.attack - 1e-9 || f.death < last.death - 1e-9) mono = false
  last = f
}
ok(mono, 'scene time, attack and death never run backwards')

const [f0, f1] = BEATS.freeze
const a = frameAt(f0 + 1, b), z = frameAt(f1 - 1, b)
ok(a.frozen && z.frozen, 'there is a freeze beat')
ok(a.world === z.world && a.attack === z.attack && a.death === z.death, 'the world is completely still during the freeze')
ok(dist(a.cam.pos, z.cam.pos) > 3, 'the camera travels a long way while frozen (bullet time)')
ok(Math.abs(a.attack - b.impactAt) < 0.01 && Math.abs(a.impact) < 1, 'it freezes on the moment of impact')
ok(worldAt(BEATS.windup[1]) - worldAt(BEATS.windup[0]) < (BEATS.windup[1] - BEATS.windup[0]) / 2, 'the wind-up is in slow motion')
const end = frameAt(DURATION, b)
ok(end.attack === 1 && end.death === 1 && end.title, 'ends with the blow complete, the king down and the title up')
ok(end.approach === 1 && frameAt(0, b).approach === 0, 'the attacker closes the distance')
let jump = 0
for (let t = 16; t <= DURATION; t += 16) {
  const d = dist(frameAt(t, b).cam.pos, frameAt(t - 16, b).cam.pos)
  if (Math.abs(t - f1) > 16) jump = Math.max(jump, d) // one deliberate cut as the freeze releases
}
ok(jump < 0.15, `camera has no unintended jumps (max step ${jump.toFixed(3)})`)
if (fails) { console.log(fails + ' failed'); process.exit(1) }
console.log('DIRECTOR TESTS PASSED')
