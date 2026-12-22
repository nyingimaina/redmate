import { Chess } from 'chess.js'
import type { BoardState } from '../core/types'
import { threatTo } from './threat'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }
const board = (fen: string): BoardState => Object.fromEntries(new Chess(fen).board().flat().filter((c) => !!c).map((c) => [c!.square, { type: c!.type, color: c!.color }]))

const start = threatTo(board(new Chess().fen()), 'w')
const down = threatTo(board('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1'), 'w')
const hunted = threatTo(board('6k1/8/8/8/8/5q2/6r1/6K1 w - - 0 1'), 'w')
ok(start === 0, `a quiet start is calm (${start})`)
ok(down > 0.3 && down < 0.7, `losing the queen is worrying (${down.toFixed(2)})`)
ok(hunted > 0.8 && hunted > down, `a cornered king is dire (${hunted.toFixed(2)})`)
ok(threatTo(board('6k1/8/8/8/8/5q2/6r1/6K1 w - - 0 1'), 'b') < 0.1, 'and calm for the side doing the hunting')
if (failed) process.exit(1)
console.log('THREAT TESTS PASSED')
