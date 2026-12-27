// Reading the book: contents, pages, boards that make you move, puzzles, and a challenge to finish.
import { Chess } from 'chess.js'
import { boardOf } from '../core/game'
import type { Color, PieceType } from '../core/types'
import { split } from '../review/position'
import { CHAPTERS, goodOf, type Chapter, type TryPage } from './chapters'
import type { PracticeBoard } from './practice'
import type { Progress } from './progress'
import { drillsFor, promptFor, type Puzzle } from './puzzles'
import { levelOf } from './skills'

const KEY = 'bc:book'
interface Place { chapter?: string; page: number; done: string[] }
const load = (): Place => {
  try {
    return { page: 0, done: [], ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return { page: 0, done: [] }
  }
}
const keep = (change: Partial<Place>) => localStorage.setItem(KEY, JSON.stringify({ ...load(), ...change }))

export interface BookDeps {
  board: PracticeBoard
  into: HTMLElement
  progress: Progress
  pool: Puzzle[]
  back(): void
  playOut(fen: string): void
}

const add = <K extends keyof HTMLElementTagNameMap>(into: Element, tag: K, words = '', cls = '') => {
  const el = document.createElement(tag)
  el.textContent = words
  el.className = cls
  into.appendChild(el)
  return el
}
const button = (into: Element, label: string, act: () => void, cls = '') => {
  const b = add(into, 'button', label, cls)
  b.type = 'button'
  b.addEventListener('click', act)
  return b
}

/** A page of the book: one position, one question. */
interface Exercise { fen: string; ask: string; praise: string; miss: string; good: string[]; first?(right: boolean): void }

export function openBook(deps: BookDeps) {
  const { board, into, progress } = deps
  let visit = 0 // a move still awaited from a page already left is ignored

  /** Full screen for words; the board in view when there is something to do on it. */
  const reading = (on: boolean) => into.closest('.learn')?.classList.toggle('reading', on)
  const leave = () => { visit++; board.review(); into.textContent = '' }

  function contents() {
    leave()
    reading(true)
    const place = load()
    add(into, 'h3', 'From first moves to club player')
    const current = CHAPTERS.find((c) => c.id === place.chapter)
    if (current) button(into, `Continue: ${current.title}`, () => page(current, place.page), 'primary')
    CHAPTERS.forEach((c, i) => button(into, `${place.done.includes(c.id) ? '\u2713 ' : ''}${i + 1}. ${c.title}`, () => page(c, 0), 'learn-skill'))
    button(into, 'Back', () => { reading(false); deps.back() })
  }

  /** `then` offers the way on once the answer is right. */
  async function exercise(x: Exercise, then: () => void) {
    leave()
    const mine = visit
    const chess = new Chess(x.fen)
    const side = chess.turn() as Color
    add(into, 'h3', x.ask)
    const said = add(into, 'div', '')
    add(said, 'p', `${side === 'w' ? 'White' : 'Black'} to move. Play it on the board.`)
    board.orient(side)
    board.setPosition(boardOf(chess))
    let graded = false
    const grade = (right: boolean) => { if (!graded) { graded = true; x.first?.(right) } }
    const legal = chess.moves({ verbose: true }).map((m) => ({ from: m.from, to: m.to, promotion: m.promotion as PieceType | undefined }))
    const show = button(into, 'Show me', () => {
      grade(false)
      visit++
      show.remove()
      const answer = new Chess(x.fen)
      const m = answer.move(x.good[0]!)
      board.review({ board: boardOf(answer), from: m.from, to: m.to })
      said.textContent = ''
      add(said, 'p', `${x.good[0]!}. ${x.praise}`)
      then()
    })
    const picked = await board.pick(legal, side, x.fen)
    if (mine !== visit) return
    const played = chess.move(split(`${picked.from}${picked.to}${picked.promotion ?? ''}`))
    board.review({ board: boardOf(chess), from: picked.from, to: picked.to })
    said.textContent = ''
    const right = x.good.includes(played.san) || (chess.isCheckmate() && x.good.some((s) => s.endsWith('#')))
    grade(right)
    if (right) {
      add(said, 'p', x.praise)
      show.remove()
      then()
      return
    }
    add(said, 'p', x.miss)
    button(said, 'Try again', () => void exercise({ ...x, first: undefined }, then), 'primary')
  }

  function page(chapter: Chapter, at: number) {
    const p = chapter.pages[at]
    if (!p) return contents()
    keep({ chapter: chapter.id, page: at })
    leave()
    const onward = (label = 'Next') => {
      into.querySelector(':scope > .story-controls')?.remove()
      const nav = add(into, 'div', '', 'story-controls')
      if (label) button(nav, label, () => page(chapter, at + 1), label === 'Next' ? 'primary' : '')
      if (at > 0) button(nav, 'Previous', () => page(chapter, at - 1))
      button(nav, 'Contents', contents)
    }

    if (p.kind === 'text') {
      reading(!p.fen)
      if (p.fen) board.review({ board: boardOf(new Chess(p.fen)) })
      add(into, 'h3', p.title)
      for (const words of p.words) add(into, 'p', words)
      onward()
      return
    }
    reading(false)
    if (p.kind === 'try') {
      const t: TryPage = p
      void exercise({ fen: t.fen, ask: t.ask, praise: t.praise, miss: t.miss, good: goodOf(t) }, () => onward())
      onward('Skip')
      return
    }
    if (p.kind === 'puzzles') return puzzles(drillsFor(deps.pool, p.skill, levelOf(progress.records(), p.skill), progress.seen(), p.count), 0, () => page(chapter, at + 1))
    add(into, 'h3', 'The challenge')
    add(into, 'p', p.words)
    board.review({ board: boardOf(new Chess(p.fen)) })
    button(into, 'Take the challenge', () => {
      const { done } = load()
      keep({ done: [...new Set([...done, chapter.id])], chapter: undefined, page: 0 })
      deps.playOut(p.fen)
    }, 'primary')
    onward('')
  }

  function puzzles(set: Puzzle[], at: number, done: () => void) {
    const p = set[at]
    if (!p) return done()
    const chess = new Chess(p.fen)
    const san = (uci: string) => new Chess(p.fen).move(split(uci)).san
    const skip = () => puzzles(set, at + 1, done)
    let pass: HTMLButtonElement | undefined
    const nav = () => { pass?.remove(); button(into, 'Next', skip, 'primary') }
    void exercise({
      fen: p.fen, ask: `Puzzle ${at + 1} of ${set.length}. ${promptFor(p, chess.turn() === 'w' ? 'White' : 'Black')}`,
      praise: 'That is the one.', miss: 'Not that one. Look again at checks, captures and threats.', good: p.good.map(san),
      first: (right) => progress.tried(p.skill, right, p.id),
    }, nav)
    pass = button(into, 'Skip', skip)
  }

  contents()
}
