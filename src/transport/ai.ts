import type { Color, MoveMsg, Transport } from '../core/types'
import { mainThreadEngine } from './engine'
import type { Engine } from './engine'
import { MoveQueue } from './queue'
import type { Pace } from './pace'

/** The engine as a "remote player". It replies as soon as it has a move, even mid-animation. */
export class AITransport implements Transport {
  private q = new MoveQueue<{ move: MoveMsg; fen: string }>()
  private remote: Color[] = []
  private closed = false

  constructor(private depth = 2, private minDelayMs = 250, private engine: Engine = mainThreadEngine, private pace?: Pace) {}

  start(fen: string, remoteColors: Color[]) {
    this.remote = remoteColors
    this.think(fen)
  }

  send(_move: MoveMsg, fen: string) {
    this.think(fen)
  }

  async nextMove() {
    const { move, fen } = await this.q.next()
    // Counted from the moment the board asks, so our own animation does not eat the pause.
    if (this.pace) await new Promise((r) => setTimeout(r, this.pace!(fen, move)))
    return move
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
      if (!this.closed && m) this.q.push({ move: m, fen })
    })
  }
}
