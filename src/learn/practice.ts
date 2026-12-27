// The practice panel: due mistakes, one at a time, on the player's own board.
import { Chess } from 'chess.js'
import { boardOf } from '../core/game'
import type { Color, PieceType } from '../core/types'
import { LESSONS } from '../review/explain'
import { sanOf, split } from '../review/position'
import type { ReviewBoard } from '../review/screen'
import { hint } from './hints'
import { answered, type Card, type Outcome } from './schedule'

export interface PracticeBoard extends ReviewBoard { orient(side: Color): void }

export interface PracticeDeps {
  parent: HTMLElement
  board: PracticeBoard
  /** The cards due now. */
  cards: Card[]
  /** Everything in the deck, and when the next comes due, for when nothing is. */
  total: number
  next?: number
  now(): number
  isGood(card: Card, uci: string): Promise<boolean>
  save(card: Card): Promise<void>
  onClose(): void
}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: Element, words = '') => {
  const el = document.createElement(tag)
  el.className = cls
  el.textContent = words
  parent.appendChild(el)
  return el
}
const button = (parent: Element, label: string, act: () => void, cls = '') => {
  const b = make('button', cls, parent, label)
  b.type = 'button'
  b.addEventListener('click', act)
  return b
}

export function openPractice(deps: PracticeDeps) {
  const { board, cards } = deps
  let closed = false
  let visit = 0 // a try still pending from an earlier view is ignored
  let index = 0
  let clean = 0

  const root = make('section', 'review practice', deps.parent)
  root.setAttribute('aria-label', 'Practice')
  const head = make('header', '', root)
  make('h2', '', head, 'Practice')
  button(head, 'Close', () => close())
  const detail = make('div', 'review-body', root)

  function close() {
    if (closed) return
    closed = true
    visit++
    board.review()
    root.remove()
    deps.onClose()
  }

  const say = (words: string, tag: 'h3' | 'p' = 'p') => make(tag, '', detail, words)

  function lesson(card: Card) {
    if (!card.skill) return
    const l = LESSONS[card.skill]
    say(l.why)
    make('p', 'review-habit', detail, l.habit)
  }

  function finish() {
    detail.textContent = ''
    if (cards.length) {
      say(`Done: ${clean} of ${cards.length} first try.`, 'h3')
      return
    }
    if (!deps.total) say('Your deck is empty. Review a finished game and your clear mistakes land here.')
    else say(`Nothing due.${deps.next ? ` Next card: ${new Date(deps.next).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}.` : ''}`)
  }

  function start() {
    const card = cards[index]
    if (!card) return finish()
    const side = new Chess(card.fen).turn() as Color
    let hints = 0
    let graded = false
    const grade = (outcome: Outcome) => {
      if (graded) return
      graded = true
      if (outcome === 'solved') clean++
      void deps.save(answered(card, outcome, deps.now())).catch((e) => console.warn('card not saved', e))
    }
    const nextCard = () => button(detail, 'Next', () => { index++; start() }, 'primary')

    function reveal() {
      visit++
      grade('missed')
      const best = card!.good[0]!
      board.review({ board: boardOf(new Chess(card!.fen)), from: split(best).from, to: split(best).to })
      detail.textContent = ''
      say(`Play ${sanOf(card!.fen, best)}.`, 'h3')
      lesson(card!)
      nextCard()
    }

    async function attempt() {
      const mine = ++visit
      detail.textContent = ''
      say(`Card ${index + 1} of ${cards.length} \u00b7 ${side === 'w' ? 'White' : 'Black'} to move`, 'h3')
      say(`You played ${sanOf(card!.fen, card!.played)} here. Find something better.`)
      const help = button(detail, hints < 2 ? 'Hint' : 'Show answer', () => {
        if (hints >= 2) return reveal()
        say(hint(card!.fen, card!.good[0]!, (++hints) as 1 | 2))
        if (hints === 2) help.textContent = 'Show answer'
      })
      board.orient(side)
      board.setPosition(boardOf(new Chess(card!.fen)))
      const chess = new Chess(card!.fen)
      const legal = chess.moves({ verbose: true }).map((m) => ({ from: m.from, to: m.to, promotion: m.promotion as PieceType | undefined }))
      const picked = await board.pick(legal, side, card!.fen)
      if (mine !== visit) return
      const uci = `${picked.from}${picked.to}${picked.promotion ?? ''}`
      chess.move(split(uci))
      board.review({ board: boardOf(chess), from: picked.from, to: picked.to })
      detail.textContent = ''
      say('Checking\u2026', 'h3')
      const good = uci !== card!.played && (await deps.isGood(card!, uci).catch(() => card!.good.includes(uci)))
      if (mine !== visit) return
      detail.textContent = ''
      if (good) {
        grade(hints ? 'hinted' : 'solved')
        say(`Good! ${sanOf(card!.fen, uci)} works.`, 'h3')
        lesson(card!)
        nextCard()
        return
      }
      grade('missed')
      say('Not quite.', 'h3')
      button(detail, 'Try again', () => void attempt(), 'primary')
      button(detail, 'Show answer', reveal)
    }
    void attempt()
  }

  start()
  return { close }
}
