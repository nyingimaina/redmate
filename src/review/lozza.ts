// Browser only: the engine we ship, as a Web Worker. Never imported by the Node tests.
import { createEngine, type Engine, type Port } from './engine'

export function createLozza(url: string | URL = new URL('engine/lozza12_256.js', document.baseURI)): Engine {
  const worker = new Worker(url)
  const port: Port = {
    post: (command) => worker.postMessage(command),
    listen: (onLine, onError) => {
      worker.onmessage = (e) => onLine(String(e.data))
      worker.onerror = (e) => onError(new Error(e.message || 'the engine could not start'))
    },
    close: () => worker.terminate(),
  }
  return createEngine(port)
}
