// Two phones over an in-process line, one of them mated: both should end up with the same proof.
import { linkPair } from '../net/link'
import { PeerSession } from '../transport/peer'
import { Ranked, type Store } from './live'
import { verify, type GameRecord } from './record'
import type { Transport } from '../core/types'

let failed = 0
const check = (name: string, ok: boolean) => { console.log(ok ? 'ok  -' : 'FAIL -', name); if (!ok) failed++ }
const pause = (ms = 150) => new Promise((r) => setTimeout(r, ms))

function phone(name: string, on = true) {
  let keys: CryptoKeyPair | undefined, count = 0
  const kept = new Map<string, GameRecord>(), finished: GameRecord[] = []
  const store: Store = {
    keys: async () => keys, setKeys: async (k) => { keys = k },
    records: async () => [...kept].map(([id, record]) => ({ id, record, sent: false })),
    save: async (id, record) => { kept.set(id, structuredClone(record)) },
  }
  const ranked = new Ranked(store, { wanted: () => on, name: () => name, nextNumber: () => count + 1, used: (n) => { count = n } }, (_, r) => finished.push(r))
  return { ranked, kept, finished }
}

async function match(hostOn = true, guestOn = true) {
  const a = phone('Ann', hostOn), b = phone('Ben', guestOn)
  const [x, y] = linkPair()
  const host = new PeerSession(x, true, undefined, a.ranked), guest = new PeerSession(y, false, undefined, b.ranked)
  const sides: { t: Transport; color: string; ranked?: boolean }[] = []
  host.onGame = (d, t) => { sides[0] = { t, color: d.color, ranked: d.ranked } }
  guest.onGame = (d, t) => { sides[1] = { t, color: d.color, ranked: d.ranked } }
  host.deal('')
  await pause(300)
  const white = sides.find((s) => s.color === 'w')!, black = sides.find((s) => s.color === 'b')!
  return { a, b, host, white, black }
}
async function play(white: Transport, black: Transport, line: string) {
  for (const [i, uci] of line.split(' ').entries()) {
    const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)]
    ;(i % 2 ? black : white).send({ from, to } as never, '')
    await (i % 2 ? white : black).nextMove() // as the app does: nobody replies to a move not yet here
    await pause(40)
  }
  await pause()
}

const one = await match()
check('both switches on makes it ranked', !!one.white.ranked && !!one.black.ranked)
await play(one.white.t, one.black.t, 'f2f3 e7e5 g2g4 d8h4')
check('both phones finish with a record', one.a.finished.length === 1 && one.b.finished.length === 1)
const [va, vb] = [await verify(one.a.finished[0]!), await verify(one.b.finished[0]!)]
check('the records agree and black won', va.id === vb.id && va.score === 0 && vb.score === 0)
check('names and numbers are on it', [va.white.name, va.black.name].sort().join() === 'Ann,Ben' && va.white.number === 1)

one.host.deal('')
await pause(300)
check('a rematch takes the next number', (await one.a.ranked.seat())!.number === 3 && (await one.b.ranked.seat())!.number === 3)

const two = await match()
await play(two.white.t, two.black.t, 'e2e4 e7e5')
two.black.t.resign!()
await pause(300)
const done = two.a.finished[0] && (await verify(two.a.finished[0]!))
check('a resignation reaches the winner signed', done?.score === 1 && two.b.finished.length === 1)

const off = await match(true, false)
await play(off.white.t, off.black.t, 'f2f3 e7e5 g2g4 d8h4')
check('one switch off keeps it private', !off.white.ranked && off.a.kept.size === 0 && off.b.kept.size === 0)

if (failed) process.exit(1)
console.log('LIVE RANK TESTS PASSED')
process.exit(0)
