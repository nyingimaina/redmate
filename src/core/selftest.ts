// Headless test: proves the core + Transport work with NO DOM, and that two clients
// connected only by a (serializing) loopback transport stay in sync, finishers included.
import { Game } from './game'
import { bestMove } from './ai'
import { isValidFinisher } from './finishers'
import { AITransport } from '../transport/ai'
import { loopbackPair } from '../transport/loopback'
import type { BoardState, GameEvent, LegalMove, Presenter } from './types'

class Headless implements Presenter {
  events: GameEvent[] = []
  init() {}
  setPosition(_b: BoardState) {}
  async play(e: GameEvent) { this.events.push(e) }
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

const plies = (p: Headless) => p.events.filter((e) => e.kind === 'ply')

// 1. Local human-ish (white) vs AI transport (black).
{
  const p = new Headless()
  const g = new Game({ seats: { w: 'local', b: 'remote' }, presenter: p, transport: new AITransport(1, 0), seed: 7, maxPlies: 60 })
  await g.run()
  g.stop()
  const caps = plies(p).filter((e) => e.kind === 'ply' && e.captured)
  assert(plies(p).length >= 40, `AI game ran ${plies(p).length} plies`)
  assert(caps.length > 0, `${caps.length} captures occurred`)
  assert(caps.every((e) => e.kind === 'ply' && isValidFinisher(e.captured!.finisherId, g.roster.characters[e.attackerId!]!.weapon.class, e.captured!.piece.type)), 'all finisher ids valid for the attacker weapon class')
}

// 2. Two independent games over a loopback "network".
{
  const [ta, tb] = loopbackPair(5)
  const pa = new Headless(), pb = new Headless()
  const a = new Game({ seats: { w: 'local', b: 'remote' }, presenter: pa, transport: ta, seed: 99, maxPlies: 50 })
  const b = new Game({ seats: { w: 'remote', b: 'local' }, presenter: pb, transport: tb, seed: 99, maxPlies: 50 })
  await Promise.all([a.run(), b.run()])
  const sig = (p: Headless) => plies(p).map((e) => e.kind === 'ply' ? `${e.san}|${e.attackerId}|${e.captured?.finisherId ?? ''}|${e.captured?.victimId ?? ''}` : '').join(',')
  assert(plies(pa).length === 50, `both clients played ${plies(pa).length} plies`)
  assert(sig(pa) === sig(pb), 'clients agree on every move AND every finisher')
  assert(a.chess.fen() === b.chess.fen(), 'final positions identical')
}

// 3. A hostile remote move must be rejected, not applied.
{
  const [ta, tb] = loopbackPair(0)
  const p = new Headless()
  const g = new Game({ seats: { w: 'remote', b: 'local' }, presenter: p, transport: tb, seed: 1, maxPlies: 2 })
  ta.send({ from: 'e2', to: 'e5' }, '') // illegal teleport
  ta.send({ from: 'e2', to: 'e4' }, '') // then a legal one
  await g.run()
  assert(plies(p)[0]?.kind === 'ply' && (plies(p)[0] as any).san === 'e4', 'illegal remote move ignored, next legal one applied')
}
// 4. Checkmate carries a king fatality: valid for the mating piece's class, identical on both clients, never sent on the wire.
{
  const line = [['e2','e4'],['e7','e5'],['d1','h5'],['b8','c6'],['f1','c4'],['g8','f6'],['h5','f7']] as const
  class Scripted extends Headless {
    n = 0
    constructor(private parity: number) { super() }
    async pickMove() { const [from, to] = line[this.n * 2 + this.parity]!; this.n++; return { from, to } }
  }
  const [ta, tb] = loopbackPair(0)
  const pw = new Scripted(0), pbk = new Scripted(1)
  const a = new Game({ seats: { w: 'local', b: 'remote' }, presenter: pw, transport: ta, seed: 21 })
  const b = new Game({ seats: { w: 'remote', b: 'local' }, presenter: pbk, transport: tb, seed: 21 })
  const [over] = await Promise.all([a.run(), b.run()])
  const mateW = plies(pw).at(-1), mateB = plies(pbk).at(-1)
  assert(over?.kind === 'gameover' && over.reason === 'checkmate' && over.loserKing === 'e8', 'checkmate ends the game and names the fallen king')
  assert(mateW?.kind === 'ply' && mateW.mate?.square === 'e8', 'the mating ply carries a fatality on the king')
  assert(mateW?.kind === 'ply' && isValidFinisher(mateW.mate!.finisherId, a.roster.characters[mateW.attackerId!]!.weapon.class, 'k'), 'mate finisher is valid for the mating piece class vs a king')
  assert(mateW?.kind === 'ply' && mateB?.kind === 'ply' && mateW.mate!.finisherId === mateB.mate!.finisherId, 'both clients derive the same mate finisher with nothing sent')
  assert(plies(pw).slice(0, -1).every((e) => e.kind === 'ply' && !e.mate), 'only the mating move has a mate fatality')
}
console.log('ALL PASSED')
process.exit(0)
