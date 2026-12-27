import { gain } from './exchange'
import { detect, type Seen } from './detect'
import { LESSONS } from './explain'
import { analyseAndExplain } from './explained'
import type { Line } from './engine'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }

// ---- who comes out ahead on a square, for the side to move
ok(gain('4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1', 'd5') === 9, 'an undefended queen is all profit')
ok(gain('4k3/8/4p3/3n4/8/8/3R4/4K3 w - - 0 1', 'd5') === 0, 'no one trades a rook for a defended knight')
ok(gain('4k3/8/4p3/3n4/8/2N5/8/4K3 w - - 0 1', 'd5') === 0, 'an even trade gains nothing')

// ---- patterns
const at = (fen: string, uci: string, reply: string[] = [], best: string[] = [], mark: Seen['mark'] = 'blunder') => detect({ fen, uci, reply, best, mark })
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const queen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3'
const hung = at(queen, 'h5e5', ['c6e5'])
ok(hung?.kind === 'hanging' && /queen on e5/.test(hung.what), 'a queen left to be taken')
const two = '4k3/8/3p4/4p3/8/8/4R3/4R1K1 w - - 0 1'
ok(at(two, 'e2e5', ['d6e5'])?.kind === 'exchange', 'a trade that loses material')
ok(at('4k3/8/4p3/3n4/8/2N5/8/4K3 w - - 0 1', 'c3d5', ['e6d5']) === undefined, 'an even trade is not explained away')
ok(at(queen, 'h5e5', ['g8f6']) === undefined, 'silent when the engine’s reply does not take it')
ok(at('4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1', 'e1f1', [], ['d2d5'])?.kind === 'missedPiece', 'a free piece walked past')
ok(at('4k3/8/4p3/3n4/8/8/3R4/4K3 w - - 0 1', 'e1f1', [], ['d2d5']) === undefined, 'a defended piece is not free')
ok(at('rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', 'g2g4', ['d8h4'])?.kind === 'mateAllowed', 'walking into mate')
const back = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'
ok(at(back, 'g2g3', [], ['d1d8'])?.kind === 'mateMissed', 'a mate not seen')
ok(at(back, 'g2g3', [], ['d1d7']) === undefined, 'a good move that is not mate is not called one')
ok(at('7k/5K2/8/8/8/8/8/6Q1 w - - 0 1', 'g1g6')?.kind === 'stalemate', 'stalemate while winning')
const knight = '4k3/8/8/8/3n4/8/7P/R3K3 w - - 0 1'
const fork = at(knight, 'h2h3', ['d4c2', 'e1d2', 'c2a1'])
ok(fork?.kind === 'fork' && /king/.test(fork.what) && /rook/.test(fork.what), 'a fork allowed')
ok(at('4k3/8/8/8/3n4/8/7P/4K3 w - - 0 1', 'h2h3', ['d4c2', 'e1d2']) === undefined, 'a lone check is not a fork')
ok(at(knight, 'h2h3', ['d4c2', 'e1d2', 'e8d7']) === undefined, 'nor one the line never cashes')
ok(at(queen, 'h5e5', ['c6e5'], [], 'neutral') === undefined, 'nothing to explain without a real loss')
ok(at(START, 'a2a3', ['zz']) === undefined, 'a broken line is ignored, not fatal')
ok(Object.values(LESSONS).every((l) => l.title && l.why && l.habit), 'every pattern has its why and its habit')

// ---- on a graded game
const engine = (table: Record<string, Line[]>) => ({ search: async (p: string) => table[p] ?? [{ score: { cp: 0 }, pv: ['a2a3'] }] })
const r = await analyseAndExplain({ moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5e5'] }, engine({
  'startpos moves e2e4 e7e5 d1h5 b8c6 h5e5': [{ score: { cp: 800 }, pv: ['c6e5'] }],
}), { nodes: 10, sides: ['w'] })
ok(r.moves[4]!.why?.kind === 'hanging' && !r.moves[0]!.why, 'explains the move that earned it, only that one')
const mated = await analyseAndExplain({ startFen: back, moves: ['g2g3'] }, engine({
  [`fen ${back}`]: [{ score: { mate: 1 }, pv: ['d1d8'] }],
  [`fen ${back} moves g2g3`]: [{ score: { cp: -900 }, pv: ['g7g6'] }],
}), { nodes: 10, sides: ['w'] })
ok(mated.moves[0]!.better[0]?.pv[0] === 'd1d8' && mated.moves[0]!.why?.kind === 'mateMissed', 'still names the missed mate when you stay winning')

if (failed) process.exit(1)
console.log('EXPLAIN TESTS PASSED')
