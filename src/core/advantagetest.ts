import { Chess } from 'chess.js'
import { advantage } from './advantage'
import { boardOf } from './game'
import type { PlyEvent } from './types'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }
const ply = [{ kind: 'ply' } as PlyEvent]
const at = (fen: string) => advantage(boardOf(new Chess(fen)), ply)

ok(advantage(boardOf(new Chess()), []) === 0, 'level before anyone has moved')
ok(Math.abs(at('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')) < 0.1, 'level armies read as level')
ok(at('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1') > 0.7, 'a queen up for White')
ok(at('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1') < -0.7, 'a queen up for Black')
if (failed) process.exit(1)
console.log('ADVANTAGE TESTS PASSED')
