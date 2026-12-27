// The Practice button: borrows the board from whatever game is on, and gives it back.
import { isGoodEnough } from '../review/attempt'
import type { Engine } from '../review/engine'
import type { Deck } from './deck'
import { openPractice, type PracticeBoard, type PracticeDeps } from './practice'
import { dueCards, nextDue } from './schedule'

const NODES = 50_000

export interface AttachDeps {
  button: HTMLButtonElement
  parent: HTMLElement
  board: PracticeBoard
  deck: Deck
  engine(): Engine
  game: {
    over(): boolean
    started(): boolean
    /** Another person is on the other end. */
    withFriend(): boolean
    stop(): void
    restart(): void
    /** Put the finished game's board back. */
    restore(): void
  }
  confirm(): Promise<boolean>
  tell(message: string): void
  onOpen(): void
  onClose(): void
  onBack(dismiss: () => void): () => void
  now?(): number
  /** What to open over the board; the due cards alone by default. */
  open?(deps: PracticeDeps): { close(): void }
}

export function attachPractice(deps: AttachDeps) {
  const now = deps.now ?? Date.now
  let busy = false
  let panel: { close(): void } | undefined
  let abandoned = false // someone else took the board: give nothing back

  async function open() {
    const { game } = deps
    const over = game.over()
    if (!over && game.withFriend()) return deps.tell('Finish the game with your friend first')
    if (!over && game.started() && !(await deps.confirm())) return
    const all = await deps.deck.all()
    // A live game is waiting on the board for a move; it cannot share it.
    if (!over) game.stop()
    const engine = deps.engine()
    let release = () => {}
    deps.onOpen()
    abandoned = false
    panel = (deps.open ?? openPractice)({
      parent: deps.parent, board: deps.board, now,
      cards: dueCards(all, now()), total: all.length, next: nextDue(all),
      isGood: async (card, uci) => card.good.includes(uci) || isGoodEnough(engine, { startFen: card.fen, moves: [card.played] }, 1, uci, NODES),
      save: (card) => deps.deck.save(card),
      onClose: () => {
        release()
        engine.close()
        busy = false
        panel = undefined
        deps.onClose()
        if (abandoned) return
        if (over) game.restore()
        else game.restart()
      },
    })
    release = deps.onBack(panel.close)
  }

  deps.button.addEventListener('click', () => {
    if (busy) return
    busy = true
    void open()
      .catch((e) => { console.warn('practice could not open', e); deps.tell('Practice could not open') })
      .finally(() => { if (!deps.parent.querySelector('.practice')) busy = false })
  })

  return {
    /** A new game is starting: close without restoring or restarting anything. */
    abandon() {
      abandoned = true
      panel?.close()
    },
  }
}
