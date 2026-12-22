import { Chess } from 'chess.js'
import { checkOn } from './check'
import { boardOf } from './game'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }

// Play many random games and hold this against the rules engine at every position.
let seed = 7, checks = 0, wrong = 0
const rnd = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n }
for (let game = 0; game < 300; game++) {
  const chess = new Chess()
  for (let ply = 0; ply < 200 && !chess.isGameOver(); ply++) {
    const moves = chess.moves()
    chess.move(moves[rnd(moves.length)]!)
    const found = checkOn(boardOf(chess), chess.turn())
    const king = chess.findPiece({ type: 'k', color: chess.turn() })[0]!
    const truth = chess.attackers(king, chess.turn() === 'w' ? 'b' : 'w').sort()
    if (truth.length) checks++
    if (JSON.stringify((found?.by ?? []).sort()) !== JSON.stringify(truth)) wrong++
  }
}
ok(checks > 500 && wrong === 0, `agrees with the rules on who gives check (${checks} checks, ${wrong} wrong)`)
if (failed) process.exit(1)
console.log('CHECK TESTS PASSED')
