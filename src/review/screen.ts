// The review panel. It draws itself and borrows the board; the engine and saving are handed in.
import { Chess } from 'chess.js'
import type { BoardState, Color, LegalMove, PieceType, Presenter } from '../core/types'
import type { Past } from '../presenters/types'
import type { Review, ReviewedGame } from './analyse'
import type { ExplainedMove } from './explained'
import { LESSONS, type Explanation } from './explain'
import { applyMove, fensOf, split } from './position'
import { buildView, SYMBOL, type MoveView } from './view'

export interface ReviewBoard {
  review(past?: Past): void
  setPosition: Presenter['setPosition']
  pick(legal: LegalMove[], turn: Color, fen: string): Promise<LegalMove>
}

export interface ReviewDeps {
  parent: HTMLElement
  board: ReviewBoard
  game: ReviewedGame
  /** The board before the first move and after each one. */
  boards: BoardState[]
  sides: Color[]
  analyse(onProgress: (done: number, total: number) => void, signal: AbortSignal): Promise<Review>
  assess(ply: number, uci: string): Promise<boolean>
  onClose(): void
}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: Element, text = '') => {
  const el = document.createElement(tag)
  el.className = cls
  el.textContent = text
  parent.appendChild(el)
  return el
}
const button = (parent: Element, label: string, act: () => void, cls = '') => {
  const b = make('button', cls, parent, label)
  b.type = 'button'
  b.addEventListener('click', act)
  return b
}

export function openReview(deps: ReviewDeps) {
  const { board, boards, game } = deps
  const fens = fensOf(game)
  const stop = new AbortController()
  let closed = false
  let borrowed = false // a retry put another position on the board
  let visit = 0 // anything still waiting from an earlier view is ignored
  const whys = new Map<number, Explanation>()

  const teach = (ply: number) => {
    const found = whys.get(ply)
    if (!found) return
    const lesson = LESSONS[found.kind]
    make('p', 'review-what', detail, found.what)
    make('p', '', detail, lesson.why)
    make('p', 'review-habit', detail, lesson.habit)
  }

  const root = make('section', 'review', deps.parent)
  root.setAttribute('aria-label', 'Game review')
  const head = make('header', '', root)
  make('h2', '', head, 'Game review')
  button(head, 'Close', () => close())
  const detail = make('div', 'review-detail', root)
  const body = make('div', 'review-body', root)
  const status = make('p', '', body, 'Analysing\u2026')

  function close() {
    if (closed) return
    closed = true
    visit++
    stop.abort()
    if (borrowed) board.setPosition(boards[boards.length - 1]!)
    board.review()
    root.remove()
    deps.onClose()
  }

  const show = (position: BoardState, uci?: string) => board.review({ board: position, ...(uci ? { from: split(uci).from, to: split(uci).to } : {}) })

  function select(m: MoveView) {
    visit++
    for (const el of Array.from(body.querySelectorAll('[data-ply]'))) el.classList.toggle('on', el.getAttribute('data-ply') === String(m.ply))
    show(boards[m.ply]!, m.uci)
    detail.textContent = ''
    make('h3', '', detail, `${m.number} ${m.san} \u00b7 ${m.mark}`)
    if (m.better.length) {
      button(detail, 'Find a better move', () => void retry(m), 'primary')
      button(detail, 'Show answer', () => answer(m))
    } else teach(m.ply) // nothing to try, so nothing to give away
  }

  async function retry(m: MoveView) {
    const mine = ++visit
    const before = m.ply - 1
    detail.textContent = ''
    make('h3', '', detail, 'Your turn: find a better move on the board')
    button(detail, 'Show answer', () => answer(m))
    borrowed = true
    board.setPosition(boards[before]!)
    const chess = new Chess(fens[before])
    const legal = chess.moves({ verbose: true }).map((x) => ({ from: x.from, to: x.to, promotion: x.promotion as PieceType | undefined }))
    const picked = await board.pick(legal, chess.turn() as Color, fens[before]!)
    if (mine !== visit) return
    const uci = `${picked.from}${picked.to}${picked.promotion ?? ''}`
    show(applyMove(boards[before]!, fens[before]!, uci), uci)
    detail.textContent = ''
    make('h3', '', detail, 'Checking\u2026')
    const good = uci !== m.uci && (await deps.assess(m.ply, uci).catch(() => false))
    if (mine !== visit) return
    if (good) return answer(m, 'Good move! That works.')
    detail.textContent = ''
    make('h3', '', detail, uci === m.uci ? 'That is the move you played.' : 'Not quite.')
    button(detail, 'Try again', () => void retry(m), 'primary')
    button(detail, 'Show answer', () => answer(m))
  }

  function answer(m: MoveView, lead = '') {
    visit++
    show(boards[m.ply - 1]!, m.better[0]?.uci)
    detail.textContent = ''
    if (lead) make('h3', '', detail, lead)
    make('p', '', detail, `Better than ${m.san}: ${m.better.map((b) => b.san).join(' or ')}`)
    button(detail, `What happens after ${m.san}`, () => playOut(m), 'primary')
    teach(m.ply)
  }

  /** The move made, then the engine's answer to it, one tap at a time. */
  function playOut(m: MoveView) {
    visit++
    let position = boards[m.ply]!
    const chess = new Chess(fens[m.ply])
    const line = m.reply.slice(0, 4)
    show(position, m.uci)
    detail.textContent = ''
    const said = make('p', '', detail, m.san)
    if (!line.length) return
    const next = button(detail, 'Next', () => {
      const uci = line.shift()!
      const fen = chess.fen()
      const move = chess.moves({ verbose: true }).find((x) => x.lan === uci)
      if (!move) return next.remove()
      chess.move(move.san)
      position = applyMove(position, fen, uci)
      show(position, uci)
      said.textContent += ` ${move.san}`
      if (!line.length) next.remove()
    }, 'primary')
  }

  function summary(review: Review) {
    const view = buildView(review, deps.sides, fens)
    body.textContent = ''
    make('p', 'review-praise', body, view.praise)
    make('p', 'review-counts', body, view.counts.map((c) => `${c.n} ${c.mark}`).join(' \u00b7 '))
    for (const m of review.moves as ExplainedMove[]) if (m.why) whys.set(m.ply, m.why)
    const habits = new Set(view.moves.flatMap((m) => (m.mine && whys.has(m.ply) ? [LESSONS[whys.get(m.ply)!.kind].title] : [])))
    if (habits.size) make('p', 'review-habits', body, `Habits to work on: ${[...habits].join(', ')}`)
    const turning = view.moves.filter((m) => m.turning)
    if (turning.length) {
      make('h3', '', body, 'Turning points')
      const row = make('div', 'review-turning', body)
      for (const m of turning) button(row, `${m.number} ${m.san}${SYMBOL[m.mark]}`, () => select(m))
    }
    make('h3', '', body, 'All moves')
    const list = make('div', 'review-moves', body)
    for (const m of view.moves) {
      const b = button(list, `${m.number} ${m.san}${SYMBOL[m.mark]}`, () => select(m), m.mine ? 'mine' : '')
      b.dataset.ply = String(m.ply)
      b.dataset.mark = m.mark
    }
  }

  deps.analyse((done, total) => { if (!closed) status.textContent = `Analysing move ${done} of ${total}\u2026` }, stop.signal)
    .then((review) => { if (!closed) summary(review) })
    .catch((e) => {
      if (closed) return
      console.error(e)
      status.textContent = 'Could not analyse this game.'
    })

  return { close }
}
