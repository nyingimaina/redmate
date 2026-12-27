// Analyses each finished game as soon as it is saved, and shares that work with the review panel.
import type { Engine, Line } from './engine'
import { analyseForPlayer } from '../learn/level'
import type { GameRecord } from './record'

const KEPT = 600 // searches remembered: a few games' worth

export interface BackgroundDeps {
  engine(): Engine
  nodes: number
  /** True while any game is still being analysed. */
  onBusy(busy: boolean): void
}

export function createBackgroundReview(deps: BackgroundDeps) {
  const found = new Map<string, Promise<Line[]>>()
  let real: Engine | undefined
  let holders = 0 // open panels and queued games; with none, the engine is let go

  const drop = () => { real?.close(); real = undefined }
  const release = () => { if (--holders === 0) drop() }

  /** The same question is only ever put to the engine once, whoever asks. */
  function search(position: string, nodes: number): Promise<Line[]> {
    const key = `${nodes}|${position}`
    let answer = found.get(key)
    if (!answer) {
      answer = (real ??= deps.engine()).search(position, nodes)
      found.set(key, answer)
      if (found.size > KEPT) found.delete(found.keys().next().value!)
      answer.catch(() => { found.delete(key); drop() }) // ask a fresh engine next time
    }
    return answer
  }

  function engine(): Engine {
    holders++
    let open = true
    return { search, close: () => { if (open) { open = false; release() } } }
  }

  let queue: Promise<unknown> = Promise.resolve()
  let waiting = 0
  const queued = new Set<string>()

  /** The store, unchanged for its users, with unreviewed games analysed behind their backs. */
  function store<S extends { save(record: GameRecord): Promise<void> }>(games: S): S {
    let saving: Promise<unknown> = Promise.resolve()
    const save = (record: GameRecord) => {
      const done = saving.then(() => games.save(record)) // one at a time: two at once would count mistakes twice
      saving = done.catch(() => {})
      return done
    }
    return {
      ...games,
      async save(record: GameRecord) {
        await save(record)
        if (record.review || queued.has(record.id)) return
        queued.add(record.id)
        if (waiting++ === 0) deps.onBusy(true)
        const view = engine()
        queue = queue.then(async () => {
          try {
            const review = await analyseForPlayer(record, view, { nodes: deps.nodes, sides: record.sides, onProgress: () => {}, signal: new AbortController().signal })
            if (!record.review) { // the panel may have got there first
              record.review = review
              await save(record)
            }
          } catch (e) {
            console.warn('game not analysed', e)
          } finally {
            queued.delete(record.id)
            view.close()
            if (--waiting === 0) deps.onBusy(false)
          }
        })
      },
    }
  }

  return { engine, store }
}
