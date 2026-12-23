// Two complete games talking over an in-memory line: the same path two devices take.
import { ChessClock } from '../core/clock'
import { Game } from '../core/game'
import type { GameEvent, LegalMove, Presenter, Transport } from '../core/types'
import { linkPair } from '../net/link'
import { PeerSession, type Deal } from './peer'
import { agree } from '../cine/agree'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }

function player(stopAfter = Infinity) {
  const events: GameEvent[] = []
  let picks = 0
  const p: Presenter = {
    init() {}, setPosition() {}, skip() {}, setStatus() {},
    async play(e) { events.push(e) },
    pickMove: (legal: LegalMove[]) => (++picks > stopAfter ? new Promise<never>(() => {}) : Promise.resolve(legal[(picks * 7) % legal.length]!)),
  }
  return { p, events }
}

async function table(tc = '') {
  const [a, b] = linkPair()
  const host = new PeerSession(a, true), guest = new PeerSession(b, false)
  const theirs = new Promise<[Deal, Transport]>((res) => { guest.onGame = (d, t) => res([d, t]) })
  let mine!: [Deal, Transport]
  host.onGame = (d, t) => { mine = [d, t] }
  host.deal(tc)
  return { host, mine, theirs: await theirs }
}

const sit = ([deal, transport]: [Deal, Transport], p: Presenter, clock?: ChessClock) => new Game({
  seats: { w: deal.color === 'w' ? 'local' : 'remote', b: deal.color === 'b' ? 'local' : 'remote' },
  presenter: p, transport, seed: deal.seed, maxPlies: 30, peer: true, clock,
})

{
  const t = await table('5+0')
  ok(t.theirs[0].seed === t.mine[0].seed && t.theirs[0].color !== t.mine[0].color && t.theirs[0].tc === '5+0', 'one deal: shared seed, opposite sides, same clock')
  const x = player(), y = player()
  const g1 = sit(t.mine, x.p, new ChessClock({ base: 60_000, inc: 0 })), g2 = sit(t.theirs, y.p, new ChessClock({ base: 60_000, inc: 0 }))
  await Promise.all([g1.run(), g2.run()])
  ok(g1.chess.fen() === g2.chess.fen() && x.events.length === y.events.length, `both devices play the same game (${x.events.length} plies)`)
}
{
  const t = await table()
  const g1 = sit(t.mine, player(1).p), g2 = sit(t.theirs, player(1).p)
  const runs = Promise.all([g1.run(), g2.run()])
  setTimeout(() => g1.resign(t.mine[0].color), 50)
  const [e1, e2] = await runs
  ok(e1?.kind === 'gameover' && e2?.kind === 'gameover' && e1.reason === 'resignation' && e1.result === e2.result && e1.result !== t.mine[0].color, 'resigning ends both, same winner')
}
{
  const t = await table('1+0')
  const white = t.mine[0].color === 'w' ? t.mine : t.theirs, black = white === t.mine ? t.theirs : t.mine
  const g1 = sit(white, player().p, new ChessClock({ base: 80, inc: 0 })), g2 = sit(black, player(0).p, new ChessClock({ base: 80, inc: 0 }))
  const [e1, e2] = await Promise.all([g1.run(), g2.run()])
  ok(e1?.kind === 'gameover' && e2?.kind === 'gameover' && e1.reason === 'time' && e1.result === 'w' && e2.result === 'w', 'each side calls its own flag and the other hears it')
}
{
  const t = await table()
  const guest = new Promise<string>((res) => { const [a, b] = linkPair(); const h = new PeerSession(a, true), g = new PeerSession(b, false); g.onSpeakers = res; h.setSpeakers('guest') })
  ok(await guest === 'guest' && t.host.speakers === 'both', 'the choice of which phone makes the noise reaches the other one')
}
{
  const [a, b] = linkPair()
  const host = new PeerSession(a, true, (theirs) => agree(theirs, 'regal')), guest = new PeerSession(b, false)
  const got = new Promise<Deal>((res) => { guest.onGame = (d) => res(d) })
  let dealt: Deal | undefined
  host.onGame = (d) => { dealt = d }
  host.deal('')
  const d = await got
  ok(!!d.finish?.finisher && !!d.finish.regal && JSON.stringify(d.finish) === JSON.stringify(dealt!.finish) && d.seed === dealt!.seed, 'both devices are dealt the same ending before the first move')
  const none = agree({ finishers: ['only-theirs'], regals: [] }, 'regal')
  ok(none.finisher === undefined && none.regal === undefined, 'with nothing in common, each picks its own')
  ok(agree({ finishers: ['behead'], regals: ['mali'] }, 'regal').finisher === 'behead', 'only what both have is chosen')
}
if (failed) process.exit(1)
console.log('PEER TESTS PASSED')
