// Integration test: real relay + two WebSocketTransport clients, incl. a forced disconnect.
import { Game } from '../src/core/game'
import { bestMove } from '../src/core/ai'
import { WebSocketTransport } from '../src/transport/websocket'
import type { BoardState, GameEvent, LegalMove, Presenter } from '../src/core/types'
import { startServer } from './index'

class Headless implements Presenter {
  events: GameEvent[] = []
  init() {}
  setPosition(_b: BoardState) {}
  async play(e: GameEvent) { this.events.push(e); await new Promise((r) => setTimeout(r, 2)) }
  skip() {}
  setStatus() {}
  async pickMove(_l: LegalMove[], _t: unknown, fen: string) {
    const m = bestMove(fen, 1)
    if (!m) throw new Error('no move')
    return m
  }
}
function assert(c: unknown, msg: string) {
  if (!c) { console.error('FAIL:', msg); process.exit(1) }
  console.log('ok  -', msg)
}
const sig = (p: Headless) => p.events.map((e) => e.kind === 'ply' ? `${e.san}|${e.captured?.finisherId ?? ''}` : e.kind).join(',')

const srv = await startServer(0)
const url = `ws://127.0.0.1:${srv.port}`
const [a, b] = await Promise.all([WebSocketTransport.connect(url, 'room1'), WebSocketTransport.connect(url, 'room1')])
assert(a.color !== b.color, `server assigned opposite colors (${a.color}/${b.color})`)
assert(a.seed === b.seed, 'both clients share one seed')

// third client must be refused
let refused = false
await WebSocketTransport.connect(url, 'room1').catch(() => (refused = true))
assert(refused, 'third client refused: room full')

const mk = (j: typeof a, p: Headless) => new Game({
  seats: { w: j.color === 'w' ? 'local' : 'remote', b: j.color === 'b' ? 'local' : 'remote' },
  presenter: p, transport: j.transport, seed: j.seed, history: j.history, maxPlies: 40,
})
const pa = new Headless(), pb = new Headless()
const ga = mk(a, pa), gb = mk(b, pb)
// Drop A's connection twice mid-game; it must resync and finish.
setTimeout(() => a.transport.dropForTest(), 150)
setTimeout(() => a.transport.dropForTest(), 700)
await Promise.all([ga.run(), gb.run()])
assert(pa.events.length === 40 && pb.events.length === 40, `both played 40 plies despite 2 disconnects`)
assert(sig(pa) === sig(pb), 'identical moves and finishers on both clients')
assert(ga.chess.fen() === gb.chess.fen(), 'identical final positions')

// Late joiner / rejoin with history: new connection to the same room with the token reclaims the seat.
const a2 = await WebSocketTransport.connect(url, 'room1', a.transport.seatToken)
assert(a2.history.length === 40, 'rejoin receives full history (40 moves)')
assert(a2.color === a.color, 'rejoin with stored token reclaims the same seat')
const replay = new Game({ seats: { w: 'local', b: 'local' }, presenter: new Headless(), history: a2.history, maxPlies: 40 })
assert(replay.chess.fen() === ga.chess.fen(), 'history replay reproduces the exact position')

// Resignation reaches the other side, ends both games, and is remembered for a rejoin.
const c = await WebSocketTransport.connect(url, 'room2'), d = await WebSocketTransport.connect(url, 'room2')
const gc = mk(c, new Headless()), gd = mk(d, new Headless())
const runs = Promise.all([gc.run(), gd.run()])
setTimeout(() => gc.resign(c.color), 100)
const [ec, ed] = await runs
assert(ec?.kind === 'gameover' && ed?.kind === 'gameover' && ec.reason === 'resignation' && ec.result === ed.result && ec.result !== c.color, 'resignation ends both games with the same winner')
const d2 = await WebSocketTransport.connect(url, 'room2', d.transport.seatToken)
const again = await mk(d2, new Headless()).run()
assert(again?.kind === 'gameover' && again.reason === 'resignation', 'rejoining a resigned room shows it resigned')

// Timed rooms: the opener's control wins, and the relay reports the clocks after each move.
const e = await WebSocketTransport.connect(url, 'room3', undefined, '1+0'), f = await WebSocketTransport.connect(url, 'room3', undefined, '10+0')
assert(e.tc === '1+0' && f.tc === '1+0' && f.clock?.w === 60_000, 'both players get the time control of whoever opened the room')
const [white, black] = e.color === 'w' ? [e, f] : [f, e]
const heard = new Promise<{ running: string | null }>((res) => { black.transport.onClock = (st) => { if (st.running) res(st) } })
white.transport.send({ from: 'e2', to: 'e4' }, '')
assert((await heard).running === 'b', "the relay starts Black's clock after White's first move")

for (const j of [a, b, a2, c, d, d2, e, f]) j.transport.close()
await srv.close()
console.log('NET TESTS PASSED')
process.exit(0)
