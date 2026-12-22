// The AI's strength as a ladder of small steps, and the "Adaptive" setting that walks it: win a
// couple and it climbs, lose a couple and it eases off.
import { Chess } from 'chess.js'
import type { LegalMove } from '../core/types'
import type { Engine } from './engine'

/** depth = how far the engine looks; slip = chance it plays some other move instead. */
export const LADDER = [
  { depth: 1, slip: 0.45 }, { depth: 1, slip: 0.2 }, { depth: 1, slip: 0 }, { depth: 2, slip: 0.22 },
  { depth: 2, slip: 0.08 }, { depth: 2, slip: 0 }, { depth: 3, slip: 0.1 }, { depth: 3, slip: 0 },
] as const
export const START_STEP = 3

export interface Form { step: number; streak: number }

/** `score`: 1 the player won, 0 lost, 0.5 drew. Two the same way in a row move one step. */
export function afterGame({ step, streak }: Form, score: 0 | 0.5 | 1): Form {
  if (score === 0.5) return { step, streak: 0 }
  const way = score === 1 ? 1 : -1
  const run = Math.sign(streak) === way ? streak + way : way
  if (Math.abs(run) < 2) return { step, streak: run }
  return { step: Math.max(0, Math.min(LADDER.length - 1, step + way)), streak: 0 }
}

/** An engine that plays at one rung of the ladder. */
export function atStep(engine: Engine, step: number, rnd: () => number = Math.random): Engine {
  const rung = LADDER[Math.max(0, Math.min(LADDER.length - 1, step))]!
  return async (fen) => {
    if (rnd() >= rung.slip) return engine(fen, rung.depth)
    const legal = new Chess(fen).moves({ verbose: true })
    const m = legal[Math.floor(rnd() * legal.length)]
    return m ? ({ from: m.from, to: m.to, promotion: m.promotion } as LegalMove) : null
  }
}
