// Browser-only: the engine in a Web Worker. Imported by main.ts, never by the Node tests.
import type { LegalMove } from '../core/types'
import type { Engine } from './engine'

export function createWorkerEngine(): Engine {
  const worker = new Worker(new URL('../core/ai.worker.ts', import.meta.url), { type: 'module' })
  let nextId = 0
  const pending = new Map<number, (m: LegalMove | null) => void>()
  worker.onmessage = (e: MessageEvent<{ id: number; move: LegalMove | null }>) => {
    pending.get(e.data.id)?.(e.data.move)
    pending.delete(e.data.id)
  }
  return (fen, depth) =>
    new Promise((resolve) => {
      const id = nextId++
      pending.set(id, resolve)
      worker.postMessage({ id, fen, depth })
    })
}
