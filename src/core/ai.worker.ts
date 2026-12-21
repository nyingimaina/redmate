// Runs the search off the main thread so a slow move never stalls an animation.
import { bestMove } from './ai'

const ctx = self as unknown as { onmessage: (e: MessageEvent) => void; postMessage: (m: unknown) => void }
ctx.onmessage = (e: MessageEvent<{ id: number; fen: string; depth: number }>) => {
  const { id, fen, depth } = e.data
  ctx.postMessage({ id, move: bestMove(fen, depth) })
}
