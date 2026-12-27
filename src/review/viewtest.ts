import { Chess } from 'chess.js'
import { applyMove, fensOf, sanOf } from './position'
import { buildView } from './view'
import { isGoodEnough } from './attempt'
import type { Review, MoveReview } from './analyse'
import type { BoardState } from '../core/types'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }

// ---- positions
const fens = fensOf({ moves: ['e2e4', 'e7e5', 'g1f3'] })
ok(fens.length === 4 && fens[0] === new Chess().fen() && fens[3]!.includes(' b '), 'one position before and after every move')
ok(sanOf(fens[2]!, 'g1f3') === 'Nf3' && sanOf(fens[0]!, 'e2e5') === 'e2e5', 'names a move, or leaves it as it is')
const p = (type: 'p' | 'k' | 'r' | 'q', color: 'w' | 'b', id: string) => ({ type, color, id })
const castle: BoardState = { e1: p('k', 'w', 'K'), h1: p('r', 'w', 'R'), e8: p('k', 'b', 'k') }
const castled = applyMove(castle, '4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1')
ok(castled.g1?.id === 'K' && castled.f1?.id === 'R' && !castled.e1 && !castled.h1, 'castling moves the rook, keeping who is who')
const passed = applyMove({ e5: p('p', 'w', 'P'), d5: p('p', 'b', 'x') }, '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6')
ok(passed.d6?.id === 'P' && !passed.d5, 'en passant removes the pawn taken')
ok(applyMove({ a7: p('p', 'w', 'P') }, '4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7a8q').a8?.type === 'q', 'promotion changes the piece')
ok(castle.e1?.id === 'K', 'the board given is left alone')

// ---- what the screen shows
const mv = (ply: number, san: string, mark: MoveReview['mark'], better: string[] = []): MoveReview => ({
  ply, mover: ply % 2 ? 'w' : 'b', uci: 'e2e4', san, mark, lost: 0, reply: ['b8c6'], better: better.map((u) => ({ score: { cp: 0 }, pv: [u] })),
})
const review: Review = { engine: 'x', nodes: 1, turningPoints: [3], moves: [mv(1, 'e4', 'positive'), mv(2, 'e5', 'blunder'), mv(3, 'Qh5', 'mistake', ['g1f3']), mv(4, 'Nc6', 'neutral')] }
const view = buildView(review, ['w'], fensOf({ moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6'] }))
ok(view.moves[0]!.number === '1.' && view.moves[1]!.number === '1...' && view.moves[2]!.number === '2.', 'numbers the moves')
ok(view.moves[0]!.mine && !view.moves[1]!.mine, 'knows which moves are yours')
ok(view.moves[2]!.turning && view.moves[2]!.better[0]?.san === 'Nf3', 'names the better move')
ok(view.praise.includes('e4'), 'starts with what went well')
ok(view.counts.map((c) => `${c.mark}:${c.n}`).join() === 'positive:1,mistake:1', 'counts only your own marks')
ok(buildView({ ...review, moves: [mv(1, 'e4', 'neutral')], turningPoints: [] }, ['w'], fens).praise.includes('1'), 'finds something to say when nothing stood out')

// ---- a second try
const scores = (before: number, after: number) => ({ search: async (pos: string) => [{ score: { cp: pos.endsWith('g1f3') ? after : before }, pv: ['a2a3'] }] })
ok(await isGoodEnough(scores(50, -40), { moves: ['e2e4', 'e7e5', 'd1h5'] }, 3, 'g1f3', 100), 'a move as good as the best is accepted')
ok(!(await isGoodEnough(scores(50, 300), { moves: ['e2e4', 'e7e5', 'd1h5'] }, 3, 'g1f3', 100)), 'a weak try is not')
ok(await isGoodEnough(scores(0, 0), { moves: ['f2f3', 'e7e5', 'g2g4', 'b8c6'] }, 4, 'd8h4', 100), 'mate is always good enough')

if (failed) process.exit(1)
console.log('VIEW TESTS PASSED')
