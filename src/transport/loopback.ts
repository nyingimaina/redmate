import type { Color, MoveMsg, Transport } from '../core/types'
import { MoveQueue } from './queue'

/**
 * In-memory stand-in for a network. Two ends of one pipe, so two Game instances can play
 * each other exactly as two devices would. For real play see peer.ts
 *
 */
class End implements Transport {
  inbox = new MoveQueue<MoveMsg>()
  peer!: End
  constructor(private latencyMs: number) {}
  start(_fen: string, _remote: Color[]) {}
  send(move: MoveMsg, _fen: string) {
    // Serialize like a real wire would: nothing but plain JSON crosses.
    const wire = JSON.stringify(move)
    setTimeout(() => this.peer.inbox.push(JSON.parse(wire)), this.latencyMs)
  }
  nextMove() {
    return this.inbox.next()
  }
  close() {}
}

export function loopbackPair(latencyMs = 0): [Transport, Transport] {
  const a = new End(latencyMs)
  const b = new End(latencyMs)
  a.peer = b
  b.peer = a
  return [a, b]
}
