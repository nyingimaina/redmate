import { bestMove } from '../core/ai'
import { afterGame, atStep, LADDER, type Form } from './difficulty'
import { humanPace } from './pace'
import { Tempo } from './tempo'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }

const t = new Tempo()
t.add(4000); t.add(5000)
ok(t.typical() === undefined, 'two moves are not yet a rhythm')
t.add(6000); t.add(300_000); t.add(1000, true)
ok(t.typical() === 5000, 'long absences and time away are ignored')

const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 8'
const quiet = { from: 'g8', to: 'f6' }
const mid = () => 0.5
const pace = (tempo?: number) => humanPace(mid, undefined, () => tempo)(fen, quiet)
ok(pace(10_000) === 8000, `answers at about 80% of your pace (${pace(10_000)} ms for 10 s)`)
ok(pace(400) === 1000 && pace(50_000) === 12_000, 'never faster than 1 s or slower than 12 s')
ok(pace(undefined) !== pace(10_000), 'before it knows you, it uses an ordinary human pace')
ok(humanPace(mid, () => 9000, () => 10_000)(fen, quiet) === 300, 'still hurries when its clock is low')

let form: Form = { step: 3, streak: 0 }
form = afterGame(form, 1); ok(form.step === 3, 'one win changes nothing')
form = afterGame(form, 1); ok(form.step === 4 && form.streak === 0, 'two wins step up')
form = afterGame(afterGame(afterGame(form, 0), 1), 0); ok(form.step === 4, 'alternating results hold the level')
form = afterGame(form, 0); ok(form.step === 3, 'two losses step down')
ok(afterGame({ step: 0, streak: -1 }, 0).step === 0 && afterGame({ step: LADDER.length - 1, streak: 1 }, 1).step === LADDER.length - 1, 'the ladder has ends')
const engine = async (f: string, d: number) => bestMove(f, d)
for (const step of [0, LADDER.length - 2]) ok(!!(await atStep(engine, step, () => 0.01)(fen, 2)), `rung ${step} always returns a move`)
if (failed) process.exit(1)
console.log('ADAPT TESTS PASSED')
