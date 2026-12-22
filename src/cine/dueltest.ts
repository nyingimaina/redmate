import { MEMORY, pickFinisher } from './finishers'
import { actorsAt, buildDuel, cameraAt, FINISHERS, freezeOf, healthAt, other, realAt, worldAt, type DuelPlan, type Mode } from './duel'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }
const plan = (mode: Mode, seed: number, extra: Partial<DuelPlan> = {}): DuelPlan => ({ mode, winner: 'w', finisher: 'behead', dominance: 0.3, seed, left: { w: 0.7, b: 0.4 }, ...extra })

const all = FINISHERS.flatMap((f) => (['w', 'b'] as const).map((winner) => buildDuel(plan('duel', 3, { finisher: f.id, winner }))))
ok(all.every((d) => d.duration > 14_000 && d.duration < 16_500), `every full finish plays for about 15 s, plus the dive in and out (${(Math.min(...all.map((d) => d.duration)) / 1000).toFixed(1)}-${(Math.max(...all.map((d) => d.duration)) / 1000).toFixed(1)} s)`)

const short = FINISHERS.map((f) => buildDuel(plan('duel', 3, { finisher: f.id, short: true })))
ok(short.every((d) => d.duration > 8_000 && d.duration < 10_500), 'the short ending keeps to about 9 s')
ok(all[0]!.drawAt >= 4000, 'the dazed king is on show for four seconds before anything else')

let finite = true, armed = true, jump = 0, sways = 0
for (const d of [...all, buildDuel(plan('execution', 3)), buildDuel(plan('draw', 4))]) {
  const lose = other(d.plan.winner)
  let prev = actorsAt(d, 0)
  for (let w = 16; w <= d.worldEnd; w += 16) {
    const now = actorsAt(d, w)
    for (const c of ['w', 'b'] as const) {
      finite &&= [now[c].x, now[c].lunge, now[c].pose.p, now[c].pose.mix, ...cameraAt(d, realAt(d, w)).pos].every(Number.isFinite)
      jump = Math.max(jump, Math.abs(now[c].x - prev[c].x))
    }
    finite &&= now.w.x < now.b.x
    if (d.plan.mode === 'duel' && w < d.drawAt) { armed &&= !!now.w.empty && !!now.b.empty; sways = Math.max(sways, Math.abs(now[lose].sway![0])) }
    prev = now
  }
}
ok(finite, 'numbers stay finite and White stays on the left')
ok(jump < 0.12, `nobody teleports (largest step ${jump.toFixed(3)} m per frame)`)
ok(armed && sways > 0.1, 'the loser sways, and no weapon shows until it is drawn')
const d = all[0]!
ok(JSON.stringify(actorsAt(d, d.drawAt)) !== JSON.stringify(actorsAt(d, d.drawAt, 500)), 'the dazed keep swaying while waiting for a tap')

const freeze = realAt(d, d.killAt)
ok(worldAt(d, freeze + 10) === worldAt(d, freeze + freezeOf(d.plan) - 10) && cameraAt(d, freeze + 100).frozen, 'time stops on the killing blow while the camera moves')
ok(all.every((x) => x.cues.every((c, i) => i === 0 || c.t >= x.cues[i - 1]!.t)), 'cues are in order')
ok(!buildDuel(plan('draw', 1)).cues.some((c) => ['sever', 'stab', 'crush', 'gun', 'blast'].includes(c.kind)), 'a draw kills nobody')
ok(all.every((x) => { const lose = other(x.plan.winner); return healthAt(x, lose, 0) > 0 && healthAt(x, lose, 0) < 0.1 && healthAt(x, lose, x.killAt) === 0 && healthAt(x, x.plan.winner, x.worldEnd) === x.plan.left![x.plan.winner] }), 'the loser starts on a sliver and empties on the blow; the winner shows what is left of their army')
ok(FINISHERS.length === 25 && new Set(FINISHERS.map((f) => f.id)).size === 25 && new Set(FINISHERS.map((f) => f.title)).size === 25, `twenty new endings on top of the first five (${FINISHERS.length})`)
const seen: string[] = []
for (let i = 0; i < 600; i++) seen.push(pickFinisher(seen.slice(-MEMORY)))
ok(seen.every((id, i) => !seen.slice(Math.max(0, i - MEMORY), i).includes(id)) && new Set(seen).size === 25, `none comes round again within ${MEMORY} games, and all turn up`)
for (const f of FINISHERS) {
  const x = buildDuel(plan('duel', 11, { finisher: f.id }))
  let good = true
  for (let w = 0; w <= x.worldEnd; w += 40) { const a = actorsAt(x, w); good &&= [a.w.x, a.b.x, a.w.pose.p, a.b.pose.p, a.w.lunge].every(Number.isFinite) && a.w.x < a.b.x }
  if (!good) ok(false, `${f.id} plays through`)
}
if (failed) process.exit(1)
console.log('DUEL TESTS PASSED')
