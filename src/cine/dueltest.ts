import { actorsAt, buildDuel, cameraAt, FINISHERS, FREEZE_MS, healthAt, other, realAt, worldAt, type DuelPlan, type Mode } from './duel'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }
const plan = (mode: Mode, seed: number, extra: Partial<DuelPlan> = {}): DuelPlan => ({ mode, winner: 'w', finisher: 'behead', dominance: 0.3, seed, ...extra })

const duels = Array.from({ length: 200 }, (_, i) => buildDuel(plan('duel', i + 1, { winner: i % 2 ? 'b' : 'w', finisher: FINISHERS[i % FINISHERS.length]!.id })))
ok(duels.every((d) => d.duration > 14_500 && d.duration < 15_500), `length is sensible (${(Math.min(...duels.map((d) => d.duration)) / 1000).toFixed(1)}-${(Math.max(...duels.map((d) => d.duration)) / 1000).toFixed(1)} s)`)
ok(duels.every((d) => d.exchanges.some((e) => e.kind === 'hit' && e.by === other(d.plan.winner))), 'the loser always lands a blow')
ok(new Set(duels.map((d) => d.exchanges.map((e) => e.kind + e.by).join())).size > 150, 'duels differ from game to game')
ok(buildDuel(plan('duel', 7)).exchanges.length === buildDuel(plan('duel', 7)).exchanges.length, 'the same seed replays the same duel')

let finite = true, jump = 0
for (const d of [...duels.slice(0, 25), buildDuel(plan('execution', 3)), buildDuel(plan('draw', 4))]) {
  let prev = actorsAt(d, 0)
  for (let w = 16; w <= d.worldEnd; w += 16) {
    const now = actorsAt(d, w)
    for (const c of ['w', 'b'] as const) {
      finite &&= [now[c].x, now[c].lunge, now[c].pose.p, now[c].pose.mix, ...cameraAt(d, realAt(d, w)).pos].every(Number.isFinite)
      jump = Math.max(jump, Math.abs(now[c].x - prev[c].x))
    }
    finite &&= now.w.x < now.b.x
    prev = now
  }
}
ok(finite, 'numbers stay finite and White stays on the left')
ok(jump < 0.12, `nobody teleports (largest step ${jump.toFixed(3)} m per frame)`)

const d = duels[0]!
const freeze = realAt(d, d.killAt)
ok(worldAt(d, freeze + 10) === worldAt(d, freeze + FREEZE_MS - 10) && cameraAt(d, freeze + 100).frozen, 'time stops on the killing blow while the camera moves')
ok(d.cues.every((c, i) => i === 0 || c.t >= d.cues[i - 1]!.t) && d.cues.some((c) => c.kind === 'sever'), 'cues are in order')
ok(buildDuel(plan('execution', 1)).exchanges.length === 0 && !buildDuel(plan('draw', 1)).cues.some((c) => ['sever', 'stab', 'crush'].includes(c.kind)), 'resignation skips the fight; a draw kills nobody')
ok(duels.every((d) => { const lose = other(d.plan.winner); return healthAt(d, 'w', 0) === 1 && healthAt(d, lose, d.killAt - 1) > 0.05 && healthAt(d, lose, d.killAt) === 0 && healthAt(d, d.plan.winner, d.worldEnd) > 0.25 }), 'health runs out for the loser on the killing blow, never for the winner')
ok(duels.every((d) => (['w', 'b'] as const).every((c) => d.health[c].every((h, i, all) => h.left <= (i ? all[i - 1]!.left : 1)))), 'health only goes down')
const tie = buildDuel(plan('draw', 4))
ok(healthAt(tie, 'w', tie.worldEnd) > 0.1 && healthAt(tie, 'b', tie.worldEnd) > 0.1, 'a draw leaves both standing')
if (failed) process.exit(1)
console.log('DUEL TESTS PASSED')
