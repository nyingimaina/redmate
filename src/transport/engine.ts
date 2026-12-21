import { bestMove } from '../core/ai'
import type { LegalMove } from '../core/types'

/** Anything that can pick a move for a position. Swap in a Worker, Stockfish, or a server. */
export type Engine = (fen: string, depth: number) => Promise<LegalMove | null>

/** Runs on the calling thread. Fine for tests; use the worker engine in the browser. */
export const mainThreadEngine: Engine = (fen, depth) => Promise.resolve(bestMove(fen, depth))
