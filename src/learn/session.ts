// The Learn screen: find your level, take one lesson, drill it, redo your mistakes, see where you stand.
import { Chess } from 'chess.js'
import { boardOf } from '../core/game'
import type { Color, PieceType } from '../core/types'
import { sanOf, split } from '../review/position'
import { openBook } from './book'
import { showExample } from './examples'
import { showShelf } from './stories'
import { hint } from './hints'
import { placementSet } from './placement'
import { openPractice, type PracticeDeps } from './practice'
import type { Progress } from './progress'
import { drillsFor, promptFor, type Puzzle } from './puzzles'
import type { Card } from './schedule'
import { levelOf, lessonFor, SKILLS, stateOf, type Skill } from './skills'

export interface SessionDeps extends PracticeDeps {
  progress: Progress
  puzzles(): Promise<Puzzle[]>
  /** Material blunders per game, if any games have been reviewed. */
  measure(): Promise<number | undefined>
  /** The newest mistake card, to play out. */
  latest(): Promise<Card | undefined>
  playOut(fen: string): void
}

const DRILLS = 4

export function openSession(deps: SessionDeps) {
  const { board, progress } = deps
  let closed = false
  let visit = 0 // anything still waiting from an earlier view is ignored
  let inner: { close(): void } | undefined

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

  const root = make('section', 'review practice learn', deps.parent)
  root.setAttribute('aria-label', 'Learn')
  const head = make('header', '', root)
  make('h2', '', head, 'Learn')
  button(head, 'Close', () => close())
  const detail = make('div', 'review-body', root)
  const say = (words: string, tag: 'h3' | 'p' = 'p', cls = '') => make(tag, cls, detail, words)
  const clear = () => { visit++; board.review(); detail.textContent = ''; return visit }

  function close() {
    if (closed) return
    closed = true
    visit++
    inner?.close()
    board.review()
    root.remove()
    deps.onClose()
  }

  async function home() {
    const mine = clear()
    const [pool, blunders, latest] = await Promise.all([deps.puzzles(), deps.measure(), deps.latest()])
    if (mine !== visit || closed) return
    const records = progress.records()
    if (!progress.placed()) {
      say('A few quick puzzles show where to start. No score, nothing to lose.')
      button(detail, 'Find your level', () => placement(pool), 'primary')
      button(detail, 'Start from the beginning', () => { progress.place([]); void home() })
    }
    button(detail, 'The book: first moves to club player', () => { clear(); openBook({ board, into: detail, progress, pool, back: () => void home(), playOut: (fen) => { close(); deps.playOut(fen) } }) }, 'primary')
    if (deps.cards.length) button(detail, `Your mistakes: ${deps.cards.length} due`, () => mistakes(), 'primary')
    // Only a skill there are puzzles for can be taught.
    const stocked = new Set(pool.map((p) => p.skill))
    const first = lessonFor(progress.weak().filter((s) => stocked.has(s)), records)
    const lesson = stocked.has(first.id) ? first : SKILLS.find((s) => stocked.has(s.id) && stateOf(records, s.id) !== 'solid') ?? first
    if (progress.placed()) button(detail, `Lesson: ${lesson.title}`, () => teach(lesson, pool), deps.cards.length ? '' : 'primary')
    if (latest) button(detail, 'Play it out: your last mistake', () => { const { fen } = latest; close(); deps.playOut(fen) })
    if (!deps.total) say('Review a finished game and your clear mistakes come back here to practise.')

    button(detail, 'Stories behind the moves', () => { clear(); showShelf({ board, into: detail, back: () => void home(), playOut: (fen) => { close(); deps.playOut(fen) } }) })
    say('Where you stand', 'h3')
    const rate = progress.cardRate()
    if (blunders !== undefined) say(`Pieces given away per game: ${Math.round(blunders * 10) / 10}`)
    if (rate !== undefined) say(`Your mistakes solved first try: ${Math.round(rate * 100)}%`)
    for (const stage of [1, 2, 3] as const) {
      const title = ['Stop losing pieces', 'See the finish', 'Simple tactics'][stage - 1]!
      const list = SKILLS.filter((s) => s.stage === stage)
      say(`${title}: ${list.filter((s) => stateOf(records, s.id) === 'solid').length} of ${list.length} solid`, 'h3')
      for (const s of list) {
        const state = stateOf(records, s.id)
        button(detail, `${s.title} \u00b7 ${state}`, () => teach(s, pool), 'learn-skill')
      }
    }
  }

  function mistakes() {
    clear()
    root.hidden = true
    inner = openPractice({
      ...deps,
      onClose: () => {
        inner = undefined
        if (closed) return
        root.hidden = false
        deps.cards.length = 0 // done for now
        void home()
      },
    })
  }

  /** One puzzle. `done` moves on; `record` hears once whether it was solved first time and unaided. */
  function puzzle(p: Puzzle, title: string, retry: boolean, done: (right: boolean) => void, record: (right: boolean) => void = () => {}) {
    let recorded = false
    const mark = (right: boolean) => { if (!recorded) { recorded = true; record(right) } }
    let at = 0
    let chess = new Chess(p.fen)
    let hints = 0
    let clean = true
    const side = chess.turn() as Color

    const finish = (right: boolean, words: string) => {
      mark(right)
      clear()
      say(words, 'h3')
      button(detail, 'Next', () => done(right), 'primary')
    }

    async function ask(note: string) {
      const mine = clear()
      say(title, 'h3')
      say(note)
      const expected = p.line[at]!
      const help = retry && button(detail, 'Hint', () => {
        clean = false
        if (hints >= 2) return reveal()
        say(hint(chess.fen(), expected, (++hints) as 1 | 2))
        if (hints === 2 && help) help.textContent = 'Show answer'
      })
      board.orient(side)
      board.setPosition(boardOf(chess))
      const legal = chess.moves({ verbose: true }).map((m) => ({ from: m.from, to: m.to, promotion: m.promotion as PieceType | undefined }))
      const picked = await board.pick(legal, side, chess.fen())
      if (mine !== visit) return
      const uci = `${picked.from}${picked.to}${picked.promotion ?? ''}`
      const next = new Chess(chess.fen())
      next.move(split(uci))
      const right = next.isCheckmate() || uci === expected || (at === 0 && p.good.includes(uci))
      board.review({ board: boardOf(next), from: picked.from, to: picked.to })
      if (!right) {
        clean = false
        mark(false)
        if (!retry) return finish(false, 'Not quite.')
        clear()
        say('Not quite.', 'h3')
        button(detail, 'Try again', () => void ask(note), 'primary')
        button(detail, 'Show answer', reveal)
        return
      }
      chess = next
      const reply = p.line[at + 1]
      if (next.isCheckmate() || !reply || uci !== expected) return finish(clean, `Good! ${sanOf(new Chess(next.history({ verbose: true }).at(-1)!.before).fen(), uci)} works.`)
      chess.move(split(reply))
      at += 2
      hints = 0
      void ask('Good. They replied: keep going.')
    }

    function reveal() {
      const best = p.line[at]!
      mark(false)
      clear()
      board.review({ board: boardOf(chess), from: split(best).from, to: split(best).to })
      say(`Play ${sanOf(chess.fen(), best)}.`, 'h3')
      button(detail, 'Next', () => done(false), 'primary')
    }

    void ask(promptFor(p, side === 'w' ? 'White' : 'Black'))
  }

  function placement(pool: Puzzle[]) {
    const set = placementSet(pool)
    const results: { puzzle: Puzzle; right: boolean }[] = []
    const next = () => {
      const p = set[results.length]
      if (!p) { progress.place(results); void home(); return }
      puzzle(p, `${results.length + 1} of ${set.length}`, false, (right) => { results.push({ puzzle: p, right }); next() })
    }
    next()
  }

  function teach(skill: Skill, pool: Puzzle[]) {
    const drills = drillsFor(pool, skill.id, levelOf(progress.records(), skill.id), progress.seen(), DRILLS)
    let index = 0
    let right = 0
    const next = () => {
      const p = drills[index]
      if (!p) {
        clear()
        say(`Lesson done: ${right} of ${drills.length} first try.`, 'h3')
        say(skill.habit, 'p', 'review-habit')
        button(detail, 'Done', () => void home(), 'primary')
        return
      }
      puzzle(p, `${skill.title} \u00b7 ${index + 1} of ${drills.length}`, true, () => { index++; next() }, (ok) => {
        progress.tried(skill.id, ok, p.id)
        if (ok) right++
      })
    }
    // One idea, one question, then the board.
    clear()
    say(skill.title, 'h3')
    say(skill.why)
    showExample(skill.id, board, detail)
    say(skill.question, 'p', 'review-habit')
    button(detail, 'Try it', next, 'primary')
  }

  void home()
  return { close }
}
