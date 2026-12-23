// Gathers the evidence of a ranked game while it is being played. Signing takes a moment, so each
// game queues its work and does it in order; play never waits for it.
import { Chess } from 'chess.js'
import { player, newKeys, signedBy, type Player } from './keys'
import { concede, gameId, signMove, signOpening, verify, type Concession, type GameRecord, type Opening, type Seat } from './record'

export interface Store {
  keys(): Promise<CryptoKeyPair | undefined>
  setKeys(k: CryptoKeyPair): Promise<void>
  records(): Promise<{ id: string; record: GameRecord; sent: boolean }[]>
  save(id: string, record: GameRecord, sent: boolean): Promise<void>
}
type Terms = Omit<Opening, 'signatures'>
export interface Offer { terms: Terms; signature: string }

export interface LiveGame {
  /** Records our move and returns our signature for it. */
  mine(uci: string): Promise<string | undefined>
  theirs(uci: string, signature: unknown): void
  /** We give up; returns the statement to send. */
  giveUp(how: Concession['how']): Promise<string | undefined>
  theyGaveUp(how: Concession['how'], signature: unknown): void
  /** Their signature on the opening. */
  countersigned(signature: unknown): void
  /** Over, however it went: hand the record on. */
  end(): void
}

export class Ranked {
  private me?: Promise<Player>
  /** `wanted` is the player's switch; `numbers` counts their ranked games. */
  constructor(
    private store: Store,
    private settings: { wanted(): boolean; name(): string; nextNumber(): number; used(n: number): void },
    private finished: (id: string, record: GameRecord) => void = () => {},
  ) {}

  player() {
    this.me ??= (async () => {
      let keys = await this.store.keys()
      if (!keys) await this.store.setKeys((keys = await newKeys()))
      return player(keys)
    })()
    return this.me
  }

  /** Our place in the next game, if ranked play is switched on. */
  async seat(): Promise<Seat | undefined> {
    if (!this.settings.wanted()) return undefined
    return { id: (await this.player()).id, name: this.settings.name().slice(0, 20), number: this.settings.nextNumber() }
  }

  /** The host deals: build and sign the opening. */
  async offer(theirs: Seat, ourColor: 'w' | 'b', tc: string): Promise<{ offer: Offer; game: LiveGame } | undefined> {
    const ours = await this.seat()
    if (!ours || ours.id === theirs.id) return undefined
    const [white, black] = ourColor === 'w' ? [ours, theirs] : [theirs, ours]
    const terms: Terms = { white, black, tc, at: Date.now(), nonce: crypto.randomUUID() }
    const me = await this.player(), signature = await signOpening(me, terms)
    this.settings.used(ours.number)
    return { offer: { terms, signature }, game: this.live(terms, ourColor, { [ourColor]: signature }) }
  }

  /**
   * The guest answers. The game is returned at once (moves may already be on their way); `signature`
   * settles once the offer has been checked, and is undefined if we will not sign it.
   */
  answer(offer: Offer, ourColor: 'w' | 'b'): { game: LiveGame; signature: Promise<string | undefined> } {
    const check = (async () => {
      const ours = await this.seat(), t = offer.terms
      const mine = ourColor === 'w' ? t.white : t.black, host = ourColor === 'w' ? t.black : t.white
      if (!ours || mine.id !== ours.id || mine.number !== ours.number || mine.name !== ours.name) throw new Error('not our seat')
      if (Math.abs(Date.now() - t.at) > 36 * 3_600_000) throw new Error('wrong date')
      const me = await this.player(), signature = await signOpening(me, t)
      this.settings.used(mine.number)
      const theirColor = ourColor === 'w' ? 'b' : 'w'
      return { signature, signatures: { [ourColor]: signature, [theirColor]: offer.signature }, host: host.id }
    })()
    return { game: this.live(offer.terms, ourColor, check.then((c) => c.signatures)), signature: check.then((c) => c.signature, () => undefined) }
  }

  private live(terms: Terms, us: 'w' | 'b', signed: Partial<Record<'w' | 'b', string>> | Promise<Partial<Record<'w' | 'b', string>>>): LiveGame {
    const them = us === 'w' ? 'b' : 'w'
    const theirSeat = us === 'w' ? terms.black : terms.white
    const record: GameRecord = { opening: { ...terms, signatures: { white: '', black: '' } }, moves: [] }
    const board = new Chess()
    let id = '', broken = false, done = false
    const complete = () => !!record.opening.signatures.white && !!record.opening.signatures.black
    let queue: Promise<unknown> = (async () => {
      const s = await signed
      record.opening.signatures = { white: s.w ?? '', black: s.b ?? '' }
      id = await gameId(terms)
    })()
    const then = <T>(work: () => Promise<T> | T) => {
      const next = queue.then(() => (broken ? undefined : work()))
      queue = next.catch(() => { broken = true }) // anything that does not check out ends the recording
      return next.catch(() => undefined)
    }
    const keep = async () => {
      if (!complete()) return
      await this.store.save(id, record, false)
      if (!done && (board.isGameOver() || record.concession)) { done = true; this.finished(id, structuredClone(record)) }
    }
    const play = async (uci: string, signature: string) => {
      board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
      record.moves.push({ uci, signature })
      await keep()
    }
    return {
      mine: (uci) => then(async () => {
        const move = await signMove(await this.player(), id, record.moves, uci)
        await play(uci, move.signature)
        return move.signature
      }),
      theirs: (uci, signature) => void then(async () => {
        const trial: GameRecord = { ...record, opening: { ...record.opening }, moves: [...record.moves, { uci, signature: String(signature) }] }
        // Their countersignature may still be on its way; the move is checked once it has arrived.
        if (complete()) await verify({ ...trial, concession: undefined })
        await play(uci, String(signature))
      }),
      giveUp: (how) => then(async () => {
        record.concession = await concede(await this.player(), id, us, how)
        await keep()
        return record.concession.signature
      }),
      theyGaveUp: (how, signature) => void then(async () => {
        if (!(await signedBy(theirSeat.id, ['concede', id, how], String(signature)))) return
        record.concession = { side: them, how, signature: String(signature) }
        await keep()
      }),
      countersigned: (signature) => void then(async () => {
        record.opening.signatures[them === 'w' ? 'white' : 'black'] = String(signature)
        await verify(record)
        await keep()
      }),
      end: () => void then(async () => {
        if (done || !complete() || record.moves.length < 4) return
        done = true
        await verify(record)
        this.finished(id, structuredClone(record))
      }),
    }
  }
}
