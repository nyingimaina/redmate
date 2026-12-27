// The book: every board is sound, and reading it works from the contents to the last challenge.
import { JSDOM } from 'jsdom'
import { Chess } from 'chess.js'
import { CHAPTERS, goodOf, type TryPage } from './chapters'
import { openSession } from './session'
import { createProgress } from './progress'
import { gain } from '../review/exchange'
import type { Puzzle } from './puzzles'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }
const tick = () => new Promise((r) => setTimeout(r, 15))

const tries = CHAPTERS.flatMap((c) => c.pages.filter((p): p is TryPage => p.kind === 'try'))
const boards = CHAPTERS.flatMap((c) => c.pages.flatMap((p) => ('fen' in p && p.fen ? [p.fen] : [])))
ok(CHAPTERS.length === 6 && CHAPTERS.every((c) => c.pages[0]!.kind === 'text' && c.pages.some((p) => p.kind === 'try') && c.pages.some((p) => p.kind === 'challenge')), 'six chapters, each with words, boards and a challenge')
ok(boards.every((f) => { try { new Chess(f); return true } catch { return false } }), 'every board is a legal position')
for (const [i, t] of tries.entries()) {
  const legal = new Chess(t.fen).moves()
  const good = goodOf(t)
  ok(good.length > 0 && good.length < legal.length && good.every((san) => legal.includes(san)), `board ${i + 1} (${t.ask.slice(0, 40)}): ${good.slice(0, 4).join(' ')}`)
}
const rule = (r: string) => tries.filter((t) => t.rule === r)
const after = (fen: string, san: string) => { const c = new Chess(fen); c.move(san); return c }
ok(rule('mate').every((t) => goodOf(t).every((m) => after(t.fen, m).isCheckmate())), 'mates are mates')
ok(rule('mate2').every((t) => goodOf(t).every((m) => { const c = after(t.fen, m); return c.moves().every((reply) => after(c.fen(), reply).moves().some((x) => x.endsWith('#'))) })), 'mates in two are forced')
ok([...rule('safe'), ...rule('stopmate')].every((t) => goodOf(t).every((m) => { const c = after(t.fen, m); return c.moves({ verbose: true }).every((x) => !x.san.endsWith('#') && (!x.captured || gain(c.fen(), x.to) === 0)) })), 'safe moves lose nothing and allow no mate')

// ---- what the engine caught
const accepts = (ask: RegExp) => goodOf(tries.find((t) => ask.test(t.ask))!)
ok(!accepts(/You are in check/).includes('Kd2'), 'escaping check must not lose the queen to a skewer')
ok(!accepts(/threatening something/).includes('Re2'), 'stopping the mate must stop the two-move mate too')
const pin = tries.find((t) => /in front of her king/.test(t.ask))!
ok(new Chess(pin.fen).board().flat().some((x) => x?.color === 'w' && x.type === 'p'), 'winning the queen leaves something to win with')
const castle = tries.find((t) => /somewhere safe/.test(t.ask))!
ok(after(castle.fen, 'O-O').moves({ verbose: true }).every((m) => !m.captured || gain(after(castle.fen, 'O-O').fen(), m.to) === 0), 'castling gives nothing away')
ok(['Nc6', 'd6', 'Qe7', 'Qf6'].every((m) => accepts(/queen has come out/).includes(m)), 'every sound defence counts')

// ---- reading it
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://x.test/' })
Object.assign(globalThis, { window: dom.window, document: dom.window.document, MutationObserver: dom.window.MutationObserver, localStorage: dom.window.localStorage })
let choose: (m: { from: string; to: string }) => void = () => {}
const board = { review: () => {}, setPosition: () => {}, orient: () => {}, pick: () => new Promise<{ from: string; to: string }>((r) => { choose = r }) }
const progress = createProgress(localStorage)
progress.place([])
let played = ''
const puzzle: Puzzle = { id: 'p1', skill: 'safeCapture', rating: 600, fen: '4k3/8/8/1b6/8/8/8/1R2K3 w - - 0 1', good: ['b1b5'], line: ['b1b5'] }
const open = () => openSession({
  parent: document.body, board, cards: [], total: 0, now: () => 0, isGood: async () => false, save: async () => {}, onClose: () => {},
  progress, puzzles: async () => [puzzle], measure: async () => undefined, latest: async () => undefined, playOut: (fen) => { played = fen },
})
const text = () => document.querySelector('.learn')?.textContent ?? ''
const press = async (label: RegExp) => { const b = [...document.querySelectorAll('button')].find((x) => label.test(x.textContent ?? '')); b?.click(); await tick(); return !!b }
const move = async (fen: string, san: string) => { const m = new Chess(fen).move(san); choose({ from: m.from, to: m.to }); await tick() }
const reading = () => document.querySelector('.learn')!.classList.contains('reading')

let session = open(); await tick()
await press(/^The book/)
ok(CHAPTERS.every((c) => text().includes(c.title)) && reading(), 'the contents list every chapter, full screen for reading')
await press(new RegExp(CHAPTERS[0]!.title))
const first = CHAPTERS[0]!.pages.findIndex((p) => p.kind === 'try')
for (let i = 0; i < first; i++) await press(/^Next/)
const t = CHAPTERS[0]!.pages[first] as TryPage
ok(text().includes(t.ask) && !reading(), 'a board page asks, with the board in view')
const wrong = new Chess(t.fen).moves().find((m) => !goodOf(t).includes(m))!
await move(t.fen, wrong)
ok(text().includes(t.miss) && !text().includes(t.praise), 'a wrong move is explained, not punished')
await press(/Try again/)
await move(t.fen, goodOf(t)[0]!)
ok(text().includes(t.praise), 'and the right one confirmed')
const count = (label: string) => [...document.querySelectorAll('.learn button')].filter((b) => b.textContent === label).length
ok(count('Next') === 1 && count('Contents') === 1 && count('Skip') === 0, 'with one row of buttons')
await press(/^Previous/); await press(/^Next/)
await press(/Show me/)
ok(count('Show me') === 0 && count('Next') === 1, 'once shown, there is nothing left to ask for')
session.close()
session = open(); await tick()
await press(/^The book/)
ok(await press(/Continue/) && text().includes(t.ask), 'it remembers the place')
for (let i = first; i < CHAPTERS[0]!.pages.findIndex((p) => p.kind === 'puzzles'); i++) await press(/^Next|^Skip/)
await move(puzzle.fen, 'Rxb5+')
ok([...document.querySelectorAll('.learn button')].every((b) => b.textContent !== 'Skip'), 'a solved puzzle only offers to go on')
ok(progress.records().safeCapture?.seen.at(-1)?.ok === true, 'puzzles in the book count')
for (let i = 0; i < 10 && !(await press(/^Take the challenge/)); i++) await press(/^Next|^Skip/)
ok(played.length > 0 && !document.querySelector('.learn'), 'a chapter ends by playing it out')
session = open(); await tick()
await press(/^The book/)
ok(/\u2713/.test(text()), 'and is ticked in the contents')
session.close()

if (failed) process.exit(1)
console.log('BOOK TESTS PASSED')
