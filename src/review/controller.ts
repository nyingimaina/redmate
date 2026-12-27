// Joins the app to the review: saves a finished game, shows the button, opens and puts away the panel.
import type { BoardState, Color, GameEvent } from '../core/types'
import { analyseForPlayer as analyse } from '../learn/level'
import { isGoodEnough } from './attempt'
import type { Engine } from './engine'
import { fromLog, type GameRecord } from './record'
import { openReview, type ReviewBoard } from './screen'
import type { createStore } from './store'

const NODES = 50_000

export interface ControllerDeps {
  button: HTMLButtonElement
  parent: HTMLElement
  store: ReturnType<typeof createStore>
  board(): ReviewBoard
  engine(): Engine
  onOpen(): void
  onClose(): void
  /** Let Back and Escape close the panel; returns the undo. */
  onBack(dismiss: () => void): () => void
}

export interface Finished {
  log: readonly GameEvent[]
  /** The board before the first move. */
  start: BoardState
  sides: Color[]
  opponent: string
}

export function createReviewController(deps: ControllerDeps) {
  let record: GameRecord | undefined
  let boards: BoardState[] = []
  let screen: { close(): void } | undefined

  const save = (r: GameRecord) => void deps.store.save(r).catch((e) => console.warn('game not saved', e))

  function open() {
    const game = record
    if (!game || screen) return
    const engine = deps.engine()
    deps.onOpen()
    let release = () => {}
    const panel = openReview({
      parent: deps.parent, board: deps.board(), game, boards, sides: game.sides,
      async analyse(onProgress, signal) {
        if (game.review) return game.review
        game.review = await analyse(game, engine, { nodes: NODES, sides: game.sides, onProgress, signal })
        save(game)
        return game.review
      },
      assess: (ply, uci) => isGoodEnough(engine, game, ply, uci, NODES),
      onClose: () => {
        release()
        engine.close()
        screen = undefined
        deps.onClose()
      },
    })
    screen = panel
    release = deps.onBack(panel.close)
  }
  deps.button.addEventListener('click', open)

  function reset() {
    screen?.close()
    record = undefined
    deps.button.hidden = true
  }

  return {
    reset,
    gameOver(done: Finished) {
      reset()
      const date = Date.now()
      record = fromLog(done.log, { id: `${date}-${Math.random().toString(36).slice(2, 8)}`, date, sides: done.sides, opponent: done.opponent }) ?? undefined
      if (!record) return
      boards = [done.start, ...done.log.flatMap((e) => (e.kind === 'ply' ? [e.boardAfter] : []))]
      save(record)
      deps.button.hidden = false
    },
  }
}
