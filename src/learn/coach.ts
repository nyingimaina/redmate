// "What can they capture now?" asked before a risky move takes effect.
import { Chess } from 'chess.js'
import type { Presenter } from '../core/types'
import { gain, VALUE } from '../review/exchange'
import { split } from '../review/position'

export type Risk = 'mate' | 'material'

/** What the move walks into, seen one reply deep. A pawn is not worth interrupting for. */
export function risk(fen: string, uci: string): Risk | null {
  const chess = new Chess(fen)
  const move = chess.move(split(uci))
  if (chess.moves().some((san) => san.endsWith('#'))) return 'mate'
  const lost = Math.max(0, ...chess.board().flat().filter((p) => p && p.color === move.color).map((p) => gain(chess.fen(), p!.square)))
  return lost - (move.captured ? VALUE[move.captured]! : 0) >= 2 ? 'material' : null
}

export interface Coach {
  enabled(): boolean
  /** True to take the move back. */
  ask(found: Risk): Promise<boolean>
}

/** The same presenter, with the question slipped in between picking a move and playing it. */
export function coachPresenter<P extends Pick<Presenter, 'pickMove'>>(view: P, coach: Coach): P {
  const pickMove: Presenter['pickMove'] = async (legal, turn, fen) => {
    for (;;) {
      const move = await view.pickMove(legal, turn, fen)
      if (!coach.enabled()) return move
      const found = risk(fen, `${move.from}${move.to}${move.promotion ?? ''}`)
      if (!found || !(await coach.ask(found))) return move
    }
  }
  return new Proxy(view, {
    get(target, key) {
      if (key === 'pickMove') return pickMove
      const value = Reflect.get(target, key)
      return typeof value === 'function' ? value.bind(target) : value
    },
    set: (target, key, value) => Reflect.set(target, key, value),
  })
}
