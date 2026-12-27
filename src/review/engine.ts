// A UCI engine behind one small interface, so the engine can be swapped. One search at a time.
import { parseBest, parseInfo, type Score } from './uci'

/** Recorded with every review: two engines can grade a move differently. */
export const ENGINE_ID = 'lozza-12.0-256'

export interface Line { score: Score; pv: string[] }

/** How to reach an engine: a Web Worker in the app, a child process in tests. */
export interface Port {
  post(command: string): void
  listen(onLine: (text: string) => void, onError: (e: Error) => void): void
  close(): void
}

export interface Searcher {
  /** `position` is what follows the UCI word, e.g. "startpos moves e2e4". Best line first. */
  search(position: string, nodes: number): Promise<Line[]>
}

export interface Engine extends Searcher { close(): void }

export function createEngine(port: Port, lines = 3): Engine {
  let onLine: (line: string) => void = () => {}
  let abort: (e: Error) => void = () => {}
  let dead: Error | undefined
  const die = (e: Error) => { dead ??= e; abort(dead) }
  port.listen((text) => { for (const l of text.split('\n')) onLine(l.trim()) }, die)

  /** Send commands and collect output until `done` recognises a line. */
  const ask = (commands: string[], done: (line: string) => boolean) => new Promise<string[]>((resolve, reject) => {
    if (dead) return reject(dead)
    const seen: string[] = []
    abort = reject
    onLine = (line) => {
      seen.push(line)
      if (!done(line)) return
      onLine = () => {}
      resolve(seen)
    }
    for (const c of commands) port.post(c)
  })

  const ready = (async () => {
    await ask(['uci'], (l) => l === 'uciok')
    await ask([`setoption name MultiPV value ${lines}`, 'isready'], (l) => l === 'readyok')
    port.post('ucinewgame')
  })()
  ready.catch(() => {}) // reported by the first search

  let last: Promise<unknown> = ready
  return {
    search(position, nodes) {
      const run = async () => {
        await ready
        const out = await ask([`position ${position}`, `go nodes ${nodes}`], (l) => parseBest(l) !== null)
        const ranked: Line[] = []
        for (const l of out) {
          const info = parseInfo(l)
          if (info) ranked[info.multipv - 1] = { score: info.score, pv: info.pv }
        }
        return ranked.filter(Boolean)
      }
      const result = last.then(run, run)
      last = result.catch(() => {})
      return result
    },
    close() {
      die(new Error('engine closed'))
      port.close()
    },
  }
}
