import { Chess } from 'chess.js'
import { SKILLS, attempt, stateOf, skillFor, newRecords, isBeginner, lessonFor, type Records } from './skills'
import { drillsFor, parsePack, type Puzzle } from './puzzles'
import { placementSet, placed } from './placement'
import { pickRow, fromRow } from './picker'
import { escapeCheck, safeCapture, noStalemate, saveAttacked } from './makers'
import { risk, coachPresenter } from './coach'
import { softened } from './softer'
import type { ExplainedReview, ExplainedMove } from '../review/explained'
import type { LegalMove, Presenter } from '../core/types'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }

// ---- skills
ok(new Set(SKILLS.map((s) => s.id)).size === SKILLS.length && SKILLS.every((s) => s.why && s.habit && s.question && [1, 2, 3].includes(s.stage)), 'every skill has a lesson, in stages 1 to 3')
let r: Records = newRecords()
ok(stateOf(r, 'fork') === 'new', 'starts new')
for (let i = 0; i < 9; i++) r = attempt(r, 'fork', true, 1)
ok(stateOf(r, 'fork') === 'learning', 'one day alone does not make a skill solid')
r = attempt(r, 'fork', true, 2)
ok(stateOf(r, 'fork') === 'solid', 'eight of ten on two days does')
r = attempt(r, 'fork', false, 3)
ok(stateOf(r, 'fork') === 'rusty', 'a miss turns it rusty')
for (let i = 0; i < 3; i++) r = attempt(r, 'fork', true, 4)
ok(stateOf(r, 'fork') === 'solid', 'and it can be won back')
ok(r.fork!.level > newRecords().fork?.level! || r.fork!.level > 800, 'success raises the difficulty')
ok(attempt(newRecords(), 'pin', false, 1).pin!.level < 800, 'a miss lowers it')
ok(skillFor('hanging') === 'hanging' && skillFor('exchange') === 'safeCapture' && skillFor('mateMissed') === 'mate1', 'a mistake points at a skill')
ok(isBeginner(newRecords()) && !isBeginner(Object.fromEntries(SKILLS.filter((s) => s.stage === 1).map((s) => [s.id, { seen: [], level: 900, solid: true }]))), 'beginner until the first stage is solid')
ok(lessonFor(['fork'], newRecords()).id === 'fork' && lessonFor([], newRecords()).stage === 1, 'the lesson follows the mistake, else the lowest open skill')

// ---- puzzles
const p = (id: string, skill: string, rating: number): Puzzle => ({ id, skill: skill as Puzzle['skill'], rating, fen: '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', good: ['a1a8'], line: ['a1a8'] })
const pool = [p('a', 'fork', 500), p('b', 'fork', 800), p('c', 'fork', 850), p('d', 'fork', 1500), p('e', 'pin', 800)]
ok(drillsFor(pool, 'fork', 820, [], 2).map((x) => x.id).join() === 'b,c', 'drills nearest your level')
ok(drillsFor(pool, 'fork', 820, ['b', 'c'], 2).map((x) => x.id).join() === 'a,d', 'unseen first')
ok(parsePack(JSON.stringify([['x', 'fork', 700, '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8']]))[0]!.good.join() === 'a1a8', 'reads the shipped pack')

// ---- placement
const set = placementSet(Array.from({ length: 90 }, (_, i) => p(String(i), SKILLS[i % SKILLS.length]!.id, 500 + (i % 9) * 100)))
ok(set.length === 9 && new Set(set.map((x) => x.skill)).size >= 6, 'a short, mixed placement')
const after = placed(newRecords(), set.map((x, i) => ({ puzzle: x, right: i < 5 })), 1)
ok(after[set[0]!.skill]!.level > 800 && after[set[8]!.skill]!.level <= 800 && stateOf(after, set[0]!.skill) !== 'solid', 'sets starting levels without declaring anything solid')

// ---- picking from the database
const row = '00abc,r6k/pp2r2p/4Rp1Q/3p4/8/1N1P2R1/PqP2bPP/7K b - - 0 24,f2g3 e6e7 b2b1 b3c1,760,75,95,900,fork middlegame,https://lichess.org/x,,'
const got = fromRow(row, 'fork')!
ok(got.good[0] === 'e6e7' && new Chess(got.fen).turn() === 'w', 'the first listed move is the opponent’s')
ok(pickRow(row)?.skill === 'fork', 'keeps a well-liked short puzzle')
ok(!pickRow(row.replace(',95,900,', ',60,900,')) && !pickRow(row.replace(',760,', ',2200,')) && !pickRow(row.replace('fork ', 'endgame ')), 'drops disliked, too hard and off-topic ones')

// ---- hand-made positions, checked by the rules
let seed = 5
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647)
const escapes = escapeCheck(5, rnd)
ok(escapes.length === 5 && escapes.every((x) => { const c = new Chess(x.fen); return c.inCheck() && x.good.every((m) => c.moves({ verbose: true }).some((y) => y.lan === m)) }), 'escape positions really are check')
const caps = safeCapture(5, rnd)
ok(caps.length === 5 && caps.every((x) => new Chess(x.fen).moves({ verbose: true }).filter((m) => m.captured).length >= 2 && x.good.length === 1), 'one safe capture among several')
const mates = noStalemate(5, rnd)
ok(mates.length === 5 && mates.every((x) => x.good.every((m) => { const c = new Chess(x.fen); c.move({ from: m.slice(0, 2), to: m.slice(2, 4) }); return c.isCheckmate() })), 'mate, with stalemate one slip away')

const saves = saveAttacked(5, rnd)
ok(saves.length === 5 && saves.every((x) => x.good.length >= 1 && x.good.length < new Chess(x.fen).moves().length), 'a piece to save, and most moves do not')

// ---- the coach
const queen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3'
ok(risk(queen, 'h5e5') === 'material' && risk(queen, 'f1c4') === null, 'sees a queen about to be lost')
ok(risk('rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', 'g2g4') === 'mate', 'sees mate coming')
ok(risk('4k3/8/4p3/3n4/8/2N5/8/4K3 w - - 0 1', 'c3d5') === null, 'an even trade passes')
const tries: LegalMove[] = [{ from: 'h5', to: 'e5' }, { from: 'f1', to: 'c4' }]
let asked = 0, on = true, takeBack = true
const view: Presenter = { pickMove: async () => tries.shift()!, init: () => {}, setPosition: () => {}, play: async () => {}, skip: () => {}, setStatus: () => {} }
const coached = coachPresenter(view, { enabled: () => on, ask: async () => { asked++; return takeBack } })
ok((await coached.pickMove([], 'w', queen)).from === 'f1' && asked === 1, 'a risky move can be taken back')
tries.push({ from: 'h5', to: 'e5' }); takeBack = false
ok((await coached.pickMove([], 'w', queen)).from === 'h5' && asked === 2, 'or kept')
tries.push({ from: 'h5', to: 'e5' }); on = false
ok((await coached.pickMove([], 'w', queen)).from === 'h5' && asked === 2, 'off means silent')

// ---- grading to the player's level
const mv = (mark: ExplainedMove['mark'], lost: number, why = false): ExplainedMove => ({ ply: 1, mover: 'w', uci: 'a2a3', san: 'a3', mark, lost, better: [], reply: [], ...(why ? { why: { kind: 'fork' as const, what: '' } } : {}) })
const review: ExplainedReview = { engine: 'x', nodes: 1, turningPoints: [1], moves: [mv('mistake', 0.15), mv('blunder', 0.4), mv('mistake', 0.15, true)] }
ok(softened(review, true).moves.map((m) => m.mark).join() === 'neutral,blunder,mistake', 'a beginner is judged on what they can see')
ok(softened(review, false) === review, 'others get every slip')

if (failed) process.exit(1)
console.log('SKILLS TESTS PASSED')
