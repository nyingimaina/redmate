// The shipped puzzles: every accepted answer survives the file, and the engine agrees with it.
import { readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { SKILLS } from './skills'
import { parsePool, promptFor, toRow, type Puzzle } from './puzzles'
import { isRival, judge } from './verify'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }

const two: Puzzle = { id: 'x', skill: 'escapeCheck', rating: 600, fen: '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', good: ['a1a8', 'a1a7'], line: ['a1a8'] }
ok(parsePool(JSON.stringify([toRow(two)]))[0]!.good.join() === 'a1a8,a1a7', 'every accepted answer survives the file')
ok(toRow({ ...two, good: ['a1a8'] }).length === 5, 'a single answer costs nothing extra')

const cp = (uci: string, n: number) => ({ uci, score: { cp: n } })
const mate = (uci: string, n: number) => ({ uci, score: { mate: n } })
ok(judge([cp('a', 300)], [cp('b', 0)]).keep.join() === 'a', 'a clearly best answer stays')
ok(judge([cp('a', -200)], [cp('b', 300)]).keep.length === 0, 'an answer the engine calls poor goes')
ok(judge([cp('a', 300), cp('c', -300)], [cp('b', 0)]).keep.join() === 'a', 'only the poor answer of several goes')
ok(judge([cp('a', 300)], [cp('b', 280)]).keep.length === 0, 'an unlisted move just as good spoils the puzzle')
ok(judge([cp('a', 900)], [cp('b', 500)]).keep.join() === 'a', 'also winning but much less is no rival')
ok(judge([mate('a', 2)], [cp('b', 900)]).keep.join() === 'a', 'mate beats material')
ok(judge([cp('a', 900)], [mate('b', 2)]).keep.length === 0, 'and an unlisted mate spoils it')

// ---- what the player is asked decides what else counts as an answer
const at = (skill: Puzzle['skill'], fen: string, good: string): Puzzle => ({ id: 'y', skill, rating: 600, fen, good: [good], line: [good] })
const mating = at('stalemate', '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8')
const capture = at('safeCapture', '4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1', 'd1d5')
ok(/Mate in one/.test(promptFor(mating, 'White')), 'a mate puzzle says so')
ok(/capture/i.test(promptFor(capture, 'White')), 'a capture puzzle says so')
ok(promptFor(two, 'Black') === 'Black to move.', 'others just say whose move it is')
ok(!isRival(mating, mating.fen, 'a1a7'), 'asked for mate, a slower win is not an answer')
ok(!isRival(capture, capture.fen, 'd1d2') && isRival({ ...capture, good: ['d1d2'], line: ['d1d2'] }, capture.fen, 'd1d5'), 'asked for a capture, only captures compete')
ok(isRival(two, two.fen, 'a1a2'), 'otherwise any move competes')

// ---- the shipped file
const pool = parsePool(readFileSync('public/puzzles.json', 'utf8'))
const legal = (p: Puzzle) => {
  try {
    for (const uci of p.good) new Chess(p.fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    const chess = new Chess(p.fen)
    for (const uci of p.line) chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    return true
  } catch {
    return false
  }
}
ok(pool.every(legal), `all ${pool.length} shipped puzzles are playable`)
ok(SKILLS.every((s) => pool.filter((p) => p.skill === s.id).length >= 40), 'every skill has at least forty')

if (failed) process.exit(1)
console.log('VERIFY TESTS PASSED')
