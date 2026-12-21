import type { Color, MoveMsg, Transport } from '../core/types'
import { MoveQueue } from './queue'

export type NetState = 'connecting' | 'open' | 'reconnecting' | 'closed'

export interface Joined {
  transport: WebSocketTransport
  color: Color
  seed: number
  /** Moves already played in this room (empty for a fresh game); feed to Game's `history`. */
  history: MoveMsg[]
}

/**
 * Online play over the relay in server/index.ts. Keeps a full local move log so that after a
 * dropped connection it can (a) receive the opponent moves it missed and (b) resend any of
 * its own moves the server never got. The server ignores duplicates, so resending is safe.
 */
export class WebSocketTransport implements Transport {
  onOpponent?: (connected: boolean) => void
  onState?: (s: NetState) => void
  onError?: (reason: string) => void

  private q = new MoveQueue<MoveMsg>()
  private log: MoveMsg[] = []
  private ws?: WebSocket
  private token?: string
  private closed = false
  private retry = 0
  private first?: { resolve: (j: Joined) => void; reject: (e: Error) => void }

  private constructor(private url: string, private room: string, token?: string) {
    this.token = token
    if (!token) try { this.token = globalThis.sessionStorage?.getItem(`bc:${room}`) ?? undefined } catch { /* no storage */ }
  }

  /** `token` reclaims a seat explicitly; in browsers it is remembered in sessionStorage automatically. */
  static connect(url: string, room: string, token?: string): Promise<Joined> {
    const t = new WebSocketTransport(url, room, token)
    return new Promise((resolve, reject) => {
      t.first = { resolve, reject }
      t.open()
    })
  }

  // Transport interface. The color/seed handshake already happened in connect().
  start(_fen: string, _remote: Color[]) {}

  send(move: MoveMsg, _fen: string) {
    this.log.push(move)
    this.raw({ t: 'move', move, n: this.log.length })
  }

  nextMove() {
    return this.q.next()
  }

  close() {
    this.closed = true
    this.ws?.close()
    this.onState?.('closed')
  }

  get seatToken() { return this.token }

  /** Test hook: simulate a network drop. */
  dropForTest() {
    this.ws?.close()
  }

  private raw(msg: unknown) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg))
  }

  private open() {
    this.onState?.(this.retry ? 'reconnecting' : 'connecting')
    const ws = new WebSocket(this.url)
    this.ws = ws
    ws.onopen = () => this.raw({ t: 'join', room: this.room, token: this.token })
    ws.onmessage = (e) => this.onMessage(JSON.parse(String(e.data)))
    ws.onclose = () => {
      if (this.ws !== ws) return
      if (this.closed) return
      if (this.first) { this.first.reject(new Error('could not connect')); this.first = undefined; return }
      this.onState?.('reconnecting')
      const delay = Math.min(5000, 400 * 2 ** this.retry++)
      setTimeout(() => !this.closed && this.open(), delay)
    }
    ws.onerror = () => {} // onclose follows; handled there
  }

  private onMessage(m: any) {
    if (m.t === 'joined') {
      this.retry = 0
      this.token = m.token
      try { globalThis.sessionStorage?.setItem(`bc:${this.room}`, m.token) } catch { /* no storage */ }
      this.onState?.('open')
      this.onOpponent?.(!!m.opponent)
      const server: MoveMsg[] = m.moves
      if (this.first) {
        this.log = server.slice()
        this.first.resolve({ transport: this, color: m.color, seed: m.seed, history: server })
        this.first = undefined
        return
      }
      // Reconnect: reconcile both directions.
      for (let i = this.log.length; i < server.length; i++) {
        this.log.push(server[i]!)
        this.q.push(server[i]!) // opponent moves we missed
      }
      for (let i = server.length; i < this.log.length; i++) {
        this.raw({ t: 'move', move: this.log[i], n: i + 1 }) // our moves the server missed
      }
    } else if (m.t === 'move') {
      if (m.n === this.log.length + 1) {
        this.log.push(m.move)
        this.q.push(m.move)
      } else if (m.n > this.log.length + 1) {
        this.ws?.close() // gap: reconnect and resync from the server's history
      }
    } else if (m.t === 'opp') {
      this.onOpponent?.(!!m.connected)
    } else if (m.t === 'error') {
      if (this.first) { this.first.reject(new Error(m.reason)); this.first = undefined; this.closed = true; this.ws?.close() }
      else this.onError?.(m.reason)
    }
  }
}
