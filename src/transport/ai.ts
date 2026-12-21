import type { Color, MoveMsg, Transport } from '../core/types'
import { mainThreadEngine } from './engine'
import type { Engine } from './engine'
import { MoveQueue } from './queue'

/** The engine as a "remote player". It replies as soon as it has a move, even mid-animation. */
export class AITransport implements Transport {
  private q = new MoveQueue<MoveMsg>()
  private remote: Color[] = []
  private closed = false

  constructor(private depth = 2, private minDelayMs = 250, private engine: Engine = mainThreadEngine) {}

  start(fen: string, remoteColors: Color[]) {
    this.remote = remoteColors
    this.think(fen)
  }

  send(_move: MoveMsg, fen: string) {
    this.think(fen)
  }

  nextMove() {
    return this.q.next()
  }

  close() {
    this.closed = true
  }

  private think(fen: string) {
    const turn = fen.split(' ')[1] as Color
    if (!this.remote.includes(turn)) return
    // Search and a short "thinking" pause run in parallel; the reply waits for both.
    const pause = new Promise<void>((r) => setTimeout(r, this.minDelayMs))
    void Promise.all([this.engine(fen, this.depth), pause]).then(([m]) => {
      if (!this.closed && m) this.q.push(m)
    })
  }
}
