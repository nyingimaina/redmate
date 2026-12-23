// Play between two devices with nothing in the middle. The host deals the game (seed, sides, clock);
// after that each side sends its moves, and is the keeper of its own clock.
import type { Link } from '../net/link'
import type { Color, MoveMsg, Transport } from '../core/types'
import { parseControl } from '../core/clock'
import { MoveQueue } from './queue'
import type { LiveGame, Offer, Ranked } from '../rank/live'
import type { Seat } from '../rank/record'
import { catalogue, readCatalogue, readFinish, type Catalogue, type Finish } from '../cine/agree'

/** Which phones play the game's sound when two are side by side. */
export type Speakers = 'both' | 'host' | 'guest'

export interface Deal { seed: number; color: Color; tc: string; finish?: Finish; ranked?: boolean }
/** How long the first deal waits to hear what the other device can show (older versions never say). */
const WAIT = 1500

class PeerTransport implements Transport {
  readonly inbox = new MoveQueue<MoveMsg>()
  onResign?: (side: Color) => void
  onFlag?: (side: Color) => void
  private live = true

  private outbox: Promise<unknown> = Promise.resolve()

  constructor(private say: (msg: object) => void, readonly record?: LiveGame) {}
  start() {}
  send(move: MoveMsg) {
    if (!this.live) return
    this.post({ t: 'move', move }, this.record && (() => this.record!.mine(move.from + move.to + (move.promotion ?? ''))))
  }
  nextMove() { return this.inbox.next() }
  resign() { if (this.live) this.post({ t: 'resign' }, this.record && (() => this.record!.giveUp('resign'))) }
  flag() { if (this.live) this.post({ t: 'flag' }, this.record && (() => this.record!.giveUp('flag'))) }
  /** Ends this game only; the line to the other device stays up for a rematch. */
  close() { this.live = false; this.record?.end() }

  /** An unranked message goes at once; a ranked one goes signed, in the order it was made. */
  private post(msg: object, sign?: () => Promise<string | undefined>) {
    if (!sign) return this.say(msg)
    const signature = sign()
    this.outbox = this.outbox.then(async () => this.say({ ...msg, sig: await signature }))
  }
}

const SQUARE = /^[a-h][1-8]$/
function readMove(m: any): MoveMsg | undefined {
  if (!m || !SQUARE.test(m.from) || !SQUARE.test(m.to)) return undefined
  return {
    from: m.from, to: m.to,
    ...(/^[qrbn]$/.test(m.promotion) ? { promotion: m.promotion } : {}),
    ...(typeof m.finisherId === 'string' ? { finisherId: m.finisherId } : {}),
    ...(Number.isFinite(m.left) && m.left >= 0 ? { left: m.left } : {}),
  }
}

function readSeat(s: any): Seat | undefined {
  if (!s || typeof s.id !== 'string' || s.id.length > 120 || !Number.isInteger(s.number) || s.number < 1) return undefined
  return { id: s.id, number: s.number, name: String(s.name ?? '').slice(0, 20) }
}
const readOffer = (o: any) => !!o && typeof o.signature === 'string' && !!readSeat(o.terms?.white) && !!readSeat(o.terms?.black)

export class PeerSession {
  /** A new game has been dealt, by us (host) or by them. */
  onGame?: (deal: Deal, transport: Transport) => void
  onLost?: () => void
  /** Either side may change where the sound plays; both hear of it. */
  onSpeakers?: (who: Speakers) => void
  speakers: Speakers = 'both'
  private game = 0
  private current?: PeerTransport
  private theirs: Color = 'b'
  private theirShows?: Catalogue
  private held?: { tc: string; timer: ReturnType<typeof setTimeout> }
  private theirSeat?: Seat | null // undefined until they have said
  private dealing = 0

  /** `choose` (used by the host) settles the ending from what the other device has. */
  constructor(private link: Link, readonly host: boolean, private choose?: (theirs: Catalogue) => Finish, private ranked?: Ranked) {
    link.onText = (text) => this.receive(text)
    link.onClose = () => this.onLost?.()
    // Whichever side is listening first, the catalogue gets across.
    link.send(JSON.stringify(host ? { t: 'ask' } : { t: 'have', ...catalogue() }))
    if (!host) void this.sit()
  }

  /** Guest: tell the host where we would sit in a ranked game, or that we would not. */
  async sit() {
    if (!this.ranked || this.host) return
    this.link.send(JSON.stringify({ t: 'seat', seat: (await this.ranked.seat()) ?? null }))
  }

  /** Host only: start a game (or a rematch) with this time control. */
  deal(tc: string) {
    if (!this.host) return
    if (this.held) clearTimeout(this.held.timer)
    this.held = undefined
    if ((this.choose && !this.theirShows) || (this.ranked && this.theirSeat === undefined)) {
      this.held = { tc, timer: setTimeout(() => { this.theirShows ??= { finishers: [], regals: [] }; this.theirSeat ??= null; this.deal(tc) }, WAIT) }
      return
    }
    const finish = this.theirShows && this.choose?.(this.theirShows)
    const seed = (Math.random() * 2 ** 32) >>> 0
    const color: Color = Math.random() < 0.5 ? 'w' : 'b'
    const game = this.game + 1
    const go = (offer?: Offer, record?: LiveGame) => {
      this.link.send(JSON.stringify({ t: 'deal', game, seed, hostColor: color, tc, finish, ranked: offer }))
      this.begin(game, { seed, color, tc, finish, ranked: !!offer }, record)
    }
    const mine = ++this.dealing
    if (!this.ranked || !this.theirSeat) return go()
    this.current?.close()
    void this.ranked.offer(this.theirSeat, color, tc).then(
      (r) => { if (mine === this.dealing) go(r?.offer, r?.game) },
      () => { if (mine === this.dealing) go() },
    )
  }

  setSpeakers(who: Speakers) {
    this.speakers = who
    this.link.send(JSON.stringify({ t: 'sound', who }))
    this.onSpeakers?.(who)
  }

  close() {
    this.link.onClose = undefined
    if (this.held) clearTimeout(this.held.timer)
    this.current?.close()
    this.link.close()
  }

  private begin(game: number, deal: Deal, record?: LiveGame) {
    this.game = game
    this.theirs = deal.color === 'w' ? 'b' : 'w'
    this.current?.close()
    this.current = new PeerTransport((msg) => this.link.send(JSON.stringify({ ...msg, game })), record)
    this.onGame?.(deal, this.current)
  }

  private receive(text: string) {
    let m: any
    try { m = JSON.parse(text) } catch { return }
    if (m?.t === 'deal') {
      if (this.host || !Number.isInteger(m.seed) || !Number.isInteger(m.game) || (m.hostColor !== 'w' && m.hostColor !== 'b')) return
      const color: Color = m.hostColor === 'w' ? 'b' : 'w'
      const answer = this.ranked && readOffer(m.ranked) ? this.ranked.answer(m.ranked, color) : undefined
      this.begin(m.game, { seed: m.seed, color, tc: parseControl(m.tc) ? m.tc : '', finish: readFinish(m.finish), ranked: !!answer }, answer?.game)
      void answer?.signature.then((sig) => { this.link.send(JSON.stringify({ t: 'signed', game: m.game, sig })); void this.sit() })
      return
    }
    if (m?.t === 'seat') {
      if (!this.host) return
      this.theirSeat = readSeat(m.seat) ?? null
      if (this.held) this.deal(this.held.tc)
      return
    }
    if (m?.t === 'ask') { if (!this.host) { this.link.send(JSON.stringify({ t: 'have', ...catalogue() })); void this.sit() } return }
    if (m?.t === 'have') {
      if (!this.host) return
      this.theirShows = readCatalogue(m)
      if (this.held) this.deal(this.held.tc)
      return
    }
    if (m?.t === 'sound') {
      if (m.who !== 'both' && m.who !== 'host' && m.who !== 'guest') return
      this.speakers = m.who
      this.onSpeakers?.(this.speakers)
      return
    }
    if (m?.game !== this.game || !this.current) return // left over from an earlier game
    const record = this.current.record
    if (m.t === 'move') {
      const move = readMove(m.move)
      if (!move) return
      record?.theirs(move.from + move.to + (move.promotion ?? ''), m.sig)
      this.current.inbox.push(move)
    } else if (m.t === 'resign' || m.t === 'flag') {
      record?.theyGaveUp(m.t, m.sig)
      if (m.t === 'resign') this.current.onResign?.(this.theirs) // a peer can only give up its own side
      else this.current.onFlag?.(this.theirs)
    } else if (m.t === 'signed' && this.host) record?.countersigned(m.sig)
  }
}
