import { pickMoments } from './reel'
import type { PlyEvent } from './types'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }
const ply = (n: number, x: Partial<PlyEvent> = {}) => ({ kind: 'ply', ply: n, check: false, ...x }) as PlyEvent
const cap = { captured: {} as never }

const quiet = [1, 2, 3, 4].map((n) => ply(n))
ok(pickMoments(quiet, 5).map((m) => m.ev.ply).join() === '1,2,3,4', 'short games use what there is, in order')
ok(pickMoments([], 5).length === 0, 'no moves, no shots')

const game = Array.from({ length: 30 }, (_, i) => ply(i + 1, i === 2 || i === 20 || i === 24 ? cap : i === 22 ? { check: true } : {}))
const got = pickMoments(game, 5)
ok(got.map((m) => m.ev.ply).join() === '21,23,25,29,30', `dramatic first, then latest, chronological (${got.map((m) => m.ev.ply)})`)
ok(got.map((m) => m.kind).join() === 'strike,check,strike,advance,advance', 'kinds follow the move')
ok(!got.some((m) => m.ev.ply === 3), 'old captures outside the window are left out')
if (failed) process.exit(1)
console.log('REEL TESTS PASSED')
