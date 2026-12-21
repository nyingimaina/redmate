import { Chess } from 'chess.js'
import type { BoardState, PlyEvent } from '../core/types'
import { moodOf } from './mood'

const ok = (c: unknown, m: string) => { if (!c) { console.error('FAIL:', m); process.exit(1) } }
function ev(fen: string, ply: number, mateThreat = false): Pick<PlyEvent, 'boardAfter' | 'check' | 'replies' | 'ply'> & { mateThreat: boolean } {
  const c = new Chess(fen)
  const boardAfter: BoardState = {}
  for (const row of c.board()) for (const sq of row) if (sq) boardAfter[sq.square] = { type: sq.type, color: sq.color }
  return { boardAfter, check: c.inCheck(), replies: c.moves().length, ply, mateThreat }
}
const start = moodOf(ev('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 0))
const mid = moodOf(ev('r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 7))
const whiteUp = moodOf(ev('4k3/8/8/8/8/8/PPPP4/RNBQK3 b Q - 0 30', 60))
const blackUp = moodOf(ev('rnbqk3/pppp4/8/8/8/8/8/4K3 w q - 0 30', 60))
const mateNet = moodOf(ev('7k/5Q2/6K1/8/8/8/8/8 b - - 0 60', 118)) // black in check-ish danger, few replies
const checkEnd = moodOf(ev('6k1/5ppp/8/8/8/8/5PPP/3QR1K1 b - - 0 40', 80))
const bareEven = moodOf(ev('8/8/4k3/8/8/4K3/8/8 w - - 0 90', 180))

// A mate threat in an otherwise quiet opening must lift tension clearly (Scholar's mate: 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6?? threatens Qxf7#).
const scholarQuiet = moodOf(ev('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 5 4', 6))
const scholarThreat = moodOf(ev('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 5 4', 6, true))
ok(scholarThreat.tension > scholarQuiet.tension + 0.35, 'mate threat raises tension: ' + scholarQuiet.tension + ' -> ' + scholarThreat.tension)
ok(start.side === 'even' && start.bias === 0, 'start is level')
ok(whiteUp.side === 'w' && whiteUp.bias > 0.5, 'white-up winning side/bias')
ok(blackUp.side === 'b' && blackUp.bias < -0.5, 'black-up winning side/bias')
ok(start.tension < 0.2, 'start is calm: ' + start.tension)
ok(mid.tension > start.tension, 'middlegame tenser than start')
ok(whiteUp.tension > mid.tension + 0.25, 'winning endgame much tenser than middlegame: ' + whiteUp.tension)
ok(mateNet.tension > 0.9, 'a mating net is near the top: ' + mateNet.tension)
// Identical position, only the number of legal replies differs.
const midEv = ev('r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 30)
const cornered = moodOf({ ...midEv, replies: 2 }), roomy = moodOf({ ...midEv, replies: 30 })
ok(cornered.tension > roomy.tension + 0.25, 'fewer replies means more tension: ' + roomy.tension + ' -> ' + cornered.tension)
ok(checkEnd.tension <= 1, 'checkEnd in range')
ok(bareEven.tension < whiteUp.tension, 'a dead-equal bare ending is not as tense as a winning one')
for (const m of [start, mid, whiteUp, blackUp, mateNet, checkEnd, bareEven]) ok(m.tension >= 0 && m.tension <= 1 && Math.abs(m.bias) <= 1, 'ranges')
console.log('MOOD TESTS PASSED', JSON.stringify({ start: +start.tension.toFixed(2), mid: +mid.tension.toFixed(2), whiteUp: +whiteUp.tension.toFixed(2), mateNet: +mateNet.tension.toFixed(2) }))
