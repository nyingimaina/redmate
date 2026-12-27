import { Chess } from 'chess.js'
import { parseBest, parseInfo } from './uci'
import { createEngine, type Line, type Port, type Searcher } from './engine'
import { betterOptions, grade, winChance, type GradeInput } from './grade'
import { analyse, AnalysisCancelled, positionCommand } from './analyse'
import { fromLog, type GameRecord } from './record'
import { createStore, type Backend } from './store'
import type { GameEvent, PlyEvent } from '../core/types'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }
const rejects = async (p: Promise<unknown>) => p.then(() => undefined, (e: unknown) => e)
const cp = (v: number, ...pv: string[]): Line => ({ score: { cp: v }, pv })
const mate = (v: number, ...pv: string[]): Line => ({ score: { mate: v }, pv })

// ---- UCI text
const info = parseInfo('info depth 12 seldepth 23 multipv 2 score cp -21 nodes 1 time 2 pv b1c3 b8c6')
ok(info?.multipv === 2 && 'cp' in info.score && info.score.cp === -21 && info.pv.join() === 'b1c3,b8c6', 'reads a scored line')
const m = parseInfo('info depth 3 score mate -2 pv a2a3')
ok(!!m && m.multipv === 1 && 'mate' in m.score && m.score.mate === -2, 'reads a mate score, multipv 1 when absent')
ok(parseInfo('info string tt bits 20') === null && parseInfo('readyok') === null, 'ignores other lines')
ok(parseBest('bestmove e2e4 ponder e7e5') === 'e2e4' && parseBest('info depth 1') === null, 'reads the best move')

// ---- engine wrapper, against a scripted port
function fakePort() {
  const sent: string[] = []
  let line: (l: string) => void = () => {}, fail: (e: Error) => void = () => {}, ended = false
  const port: Port = {
    post: (s) => {
      sent.push(s)
      queueMicrotask(() => {
        if (s === 'uci') line('uciok')
        else if (s === 'isready') line('readyok')
        else if (s.startsWith('go')) {
          line('info depth 1 multipv 2 score cp 5 pv d2d4')
          line('info depth 1 multipv 1 score cp 1 pv a2a3')
          line('info depth 2 multipv 1 score cp 30 pv e2e4 e7e5\ninfo depth 2 multipv 2 score cp 20 pv d2d4\nbestmove e2e4')
        }
      })
    },
    listen: (onLine, onError) => { line = onLine; fail = onError },
    close: () => { ended = true },
  }
  return { port, sent, fail: (e: Error) => fail(e), ended: () => ended }
}
{
  const f = fakePort(), e = createEngine(f.port)
  const [a, b] = await Promise.all([e.search('startpos', 100), e.search('startpos moves e2e4', 200)])
  ok(a.length === 2 && a[0]!.pv[0] === 'e2e4' && a[1]!.pv[0] === 'd2d4', 'keeps the last line for each rank, in order')
  ok(b.length === 2, 'answers queued searches')
  ok(f.sent.join('|') === 'uci|setoption name MultiPV value 3|isready|ucinewgame|position startpos|go nodes 100|position startpos moves e2e4|go nodes 200', 'sets up once, then one search at a time')
  e.close()
  ok(f.ended() && (await rejects(e.search('startpos', 1))) instanceof Error, 'a closed engine refuses work')
}
{
  const f = fakePort(), e = createEngine({ ...f.port, post: () => {} })
  const waiting = rejects(e.search('startpos', 1))
  f.fail(new Error('worker died'))
  ok((await waiting) instanceof Error, 'a dead worker fails the search instead of hanging')
}

// ---- grading
ok(winChance({ cp: 0 }) === 0.5 && Math.abs(winChance({ cp: 400 }) - 10 / 11) < 1e-9 && winChance({ mate: 3 }) === 1 && winChance({ mate: -1 }) === 0, 'winning chance from a score')
const base: GradeInput = { played: 'g1f3', ply: 20, legal: 30, before: [cp(30, 'g1f3'), cp(25, 'd2d4'), cp(20, 'c2c4')], after: { cp: 30 }, winsMaterial: false }
const mark = (o: Partial<GradeInput>) => grade({ ...base, ...o }).mark
ok(mark({}) === 'neutral', 'an ordinary good move is neutral')
ok(mark({ played: 'a2a3', after: { cp: -10 } }) === 'inaccuracy', 'a small drop is an inaccuracy')
ok(mark({ played: 'a2a3', after: { cp: -70 } }) === 'mistake', 'a bigger drop is a mistake')
ok(mark({ played: 'a2a3', after: { cp: -400 } }) === 'blunder', 'a large drop is a blunder')
ok(mark({ before: [cp(300, 'g1f3'), cp(0, 'd2d4')], after: { cp: 300 } }) === 'positive', 'the only good move is positive')
ok(mark({ winsMaterial: true }) === 'positive', 'winning material soundly is positive')
ok(mark({ before: [mate(2, 'g1f3'), cp(200, 'd2d4')], after: { mate: 1 } }) === 'positive', 'finding a mate is positive')
ok(mark({ played: 'a2a3', before: [mate(2, 'g1f3')], after: { cp: 900 } }) === 'blunder', 'missing a forced mate is a blunder')
ok(mark({ played: 'a2a3', after: { mate: -3 } }) === 'blunder', 'allowing a forced mate is a blunder')
ok(mark({ before: [mate(-4, 'g1f3')], after: { mate: -3 } }) === 'neutral', 'already being mated is not a new blunder')
ok(mark({ legal: 1, after: { cp: -900 } }) === 'neutral', 'a forced move is neutral')
ok(mark({ ply: 3, played: 'a2a3', after: { cp: -10 } }) === 'neutral', 'early opening slips are not picked on')
ok(mark({ ply: 3, played: 'a2a3', after: { cp: -400 } }) === 'blunder', 'but an opening blunder still counts')
ok(Math.abs(grade({ ...base, after: { cp: 200 } }).lost) === 0, 'a move never loses a negative amount')
const tactic = [cp(100, 'b1c3'), cp(95, 'd4e5'), cp(90, 'f1c4')]
ok(betterOptions(tactic, 'a2a3', 0.4, (u) => u === 'd4e5').map((l) => l.pv[0]).join() === 'd4e5,b1c3', 'offers two, the simplest first')
ok(betterOptions([cp(100, 'b1c3'), cp(-300, 'd4e5')], 'a2a3', 0.4, () => false).length === 1, 'does not offer a clearly worse line as simple')
ok(betterOptions(tactic, 'b1c3', winChance({ cp: 100 }), () => false).length === 0, 'nothing is better than the best move')

// ---- walking a game
ok(positionCommand({ moves: ['e2e4', 'e7e5'] }, 0) === 'startpos' && positionCommand({ moves: ['e2e4', 'e7e5'] }, 2) === 'startpos moves e2e4 e7e5', 'sends the move history')
ok(positionCommand({ startFen: '8/8/8/8/8/8/8/K6k w - - 0 1', moves: ['a1a2'] }, 1) === 'fen 8/8/8/8/8/8/8/K6k w - - 0 1 moves a1a2', 'from a set position too')

/** Level everywhere, except positions named here. */
function scripted(table: Record<string, Line[]>, deep: Record<string, Line[]> = {}) {
  const asked: [string, number][] = []
  const searcher: Searcher = {
    search: async (pos, nodes) => { asked.push([pos, nodes]); return (nodes > 1000 ? deep[pos] : undefined) ?? table[pos] ?? [cp(0, 'a2a3')] },
  }
  return { searcher, asked }
}
const fools = { moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'] }
{
  const s = scripted({ 'startpos moves f2f3 e7e5': [cp(-50, 'e2e4')], 'startpos moves f2f3 e7e5 g2g4': [mate(1, 'd8h4')] })
  const seen: number[] = []
  const r = await analyse(fools, s.searcher, { nodes: 1000, sides: ['w'], onProgress: (done) => seen.push(done) })
  ok(r.moves.length === 4 && r.moves[2]!.mark === 'blunder' && r.moves[3]!.mark === 'positive', 'grades both sides: the blunder and the mate')
  ok(r.moves[2]!.better[0]?.pv[0] === 'e2e4', 'says what was better')
  ok(r.turningPoints.join() === '3', 'turning points are the reviewed side’s own')
  ok(s.asked.filter(([, n]) => n === 1000).length === 4, 'does not search a finished position')
  ok(s.asked.some(([p, n]) => n === 4000 && p === 'startpos moves f2f3 e7e5 g2g4'), 'looks again, harder, at a flagged move')
  ok(seen[0] === 1 && seen[seen.length - 1] === 4, 'reports progress')
}
{
  const s = scripted({ startpos: [cp(100, 'e2e4')], 'startpos moves a2a3': [cp(100, 'e7e5')] },
    { startpos: [cp(0, 'e2e4')], 'startpos moves a2a3': [cp(0, 'e7e5')] })
  const r = await analyse({ moves: ['a2a3'] }, { search: (p, n) => s.searcher.search(p, n) }, { nodes: 1000, sides: ['w'] })
  ok(r.moves[0]!.mark === 'neutral' && r.turningPoints.length === 0, 'a mark that does not survive the second look is withdrawn')
}
{
  const stop = new AbortController()
  const s = scripted({})
  const e = await rejects(analyse(fools, s.searcher, { nodes: 1000, sides: ['w'], signal: stop.signal, onProgress: () => stop.abort() }))
  ok(e instanceof AnalysisCancelled && s.asked.length <= 2, 'stops when cancelled')
  ok((await rejects(analyse({ moves: ['e2e5'] }, s.searcher, { nodes: 1, sides: ['w'] }))) instanceof Error, 'refuses an illegal game')
}

// ---- saving games
const ply = (from: string, to: string, promotion?: string) => ({ kind: 'ply', from, to, ...(promotion ? { promotion } : {}) }) as PlyEvent
const log: GameEvent[] = [ply('f2f3'.slice(0, 2), 'f3'), ply('e7', 'e5'), ply('a7', 'a8', 'q'), { kind: 'gameover', result: 'b', reason: 'checkmate', boardAfter: {} }]
const rec = fromLog(log, { id: 'x', date: 5, sides: ['w'], opponent: 'AI' })
ok(rec?.moves.join() === 'f2f3,e7e5,a7a8q' && rec.result === 'b' && rec.reason === 'checkmate', 'records the moves and how it ended')
ok(fromLog(log.slice(0, 3), { id: 'x', date: 5, sides: ['w'], opponent: 'AI' }) === null, 'an unfinished game is not recorded')
ok(new Chess().fen().length > 0 && fromLog([log[3]!], { id: 'y', date: 1, sides: ['w'], opponent: 'AI' }) === null, 'nor one with no moves')

const memory = (): Backend => {
  const rows = new Map<string, GameRecord>()
  return { all: async () => [...rows.values()], put: async (r) => { rows.set(r.id, r) }, remove: async (id) => { rows.delete(id) } }
}
{
  const store = createStore(memory(), 3)
  for (let i = 1; i <= 5; i++) await store.save({ ...rec!, id: `g${i}`, date: i })
  ok((await store.list()).map((r) => r.id).join() === 'g5,g4,g3', 'keeps the newest, newest first')
  await store.save({ ...rec!, id: 'g4', date: 4, opponent: 'Friend' })
  ok((await store.get('g4'))?.opponent === 'Friend' && (await store.list()).length === 3, 'saving again replaces')
}

if (failed) process.exit(1)
console.log('REVIEW TESTS PASSED')
