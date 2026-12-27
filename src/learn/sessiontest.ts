// The Learn screen: placement, lessons and drills, due mistakes, progress.
import { JSDOM } from 'jsdom'
import { openSession, type SessionDeps } from './session'
import { createProgress, trackedDeck, blundersPerGame } from './progress'
import { createDeck } from './deck'
import { newCard, answered, type Card } from './schedule'
import { stateOf } from './skills'
import type { Puzzle } from './puzzles'
import type { LegalMove } from '../core/types'
import type { GameRecord } from '../review/record'

const dom = new JSDOM('<!doctype html><body></body>')
Object.assign(globalThis, { window: dom.window, document: dom.window.document, MutationObserver: dom.window.MutationObserver })

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }
const tick = () => new Promise((r) => setTimeout(r, 15))
const text = () => [...document.querySelectorAll('.practice')].find((x) => !(x as HTMLElement).hidden)?.textContent ?? ''
const press = async (label: RegExp) => {
  const b = [...document.querySelectorAll<HTMLButtonElement>('.review button')].find((x) => !x.closest('[hidden]') && label.test(x.textContent ?? ''))
  b?.click()
  await tick()
  return !!b
}
const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } }

let choose: (m: LegalMove) => void = () => {}
const positions: number[] = []
const board = {
  review: () => {}, setPosition: () => { positions.push(1) }, orient: () => {},
  pick: () => new Promise<LegalMove>((r) => { choose = r }),
}
const move = async (uci: string) => { choose({ from: uci.slice(0, 2), to: uci.slice(2, 4) }); await tick() }

// ---- progress kept on the device
const storage = memory()
let day = 100
const progress = createProgress(storage, () => day * 86_400_000)
ok(!progress.placed() && stateOf(progress.records(), 'fork') === 'new', 'starts empty')
progress.tried('fork', false, 'p1')
ok(createProgress(storage).records().fork !== undefined && progress.seen().includes('p1'), 'and is remembered')

const queen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3'
let cards: Card[] = []
const deck = trackedDeck(createDeck({ all: async () => cards, put: async (c) => { cards = [...cards.filter((x) => x.id !== c.id), c] } }), progress)
const mistake = newCard({ fen: queen, played: 'h5e5', good: ['f1c4'], skill: 'hanging' }, 0)
await deck.add([mistake])
ok(progress.records().hanging?.seen.at(-1)?.ok === false && progress.weak()[0] === 'hanging', 'a mistake in a game counts against its skill')
const before = progress.records().hanging!.seen.length
await deck.add([mistake])
ok(progress.records().hanging!.seen.length === before, 'but only once')
await deck.save(answered(cards[0]!, 'solved', 0))
ok(progress.records().hanging!.seen.at(-1)!.ok && progress.cardRate() === 1, 'a clean solve counts for it')
await deck.save(answered(cards[0]!, 'missed', 0))
ok(!progress.records().hanging!.seen.at(-1)!.ok && progress.cardRate() === 0.5, 'and a miss against it')

const game = (marks: [mark: string, why?: string][]) => ({ sides: ['w'], review: { moves: marks.map(([mark, kind]) => ({ mover: 'w', mark, ...(kind ? { why: { kind } } : {}) })) } }) as unknown as GameRecord
ok(blundersPerGame([game([['blunder', 'hanging'], ['mistake', 'exchange'], ['blunder', 'fork']]), game([['positive']])]) === 1, 'material blunders per reviewed game')
ok(blundersPerGame([]) === undefined, 'nothing to say without games')

// ---- the screen
const fork: Puzzle = { id: 'f1', skill: 'fork', rating: 800, fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', good: ['d5c7'], line: ['d5c7', 'e8d7', 'c7a8'] }
const mate: Puzzle = { id: 'm1', skill: 'mate1', rating: 800, fen: '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', good: ['a1a8'], line: ['a1a8'] }
const fresh = createProgress(memory(), () => day * 86_400_000)
let closed = 0
let played: string | undefined
const deps = (extra: Partial<SessionDeps> = {}): SessionDeps => ({
  parent: document.body, board, cards: [], total: 0, now: () => day * 86_400_000,
  isGood: async (c, uci) => c.good.includes(uci), save: async () => {}, onClose: () => { closed++ },
  progress: fresh, puzzles: async () => [fork, mate], measure: async () => 1.5, latest: async () => undefined, playOut: (fen) => { played = fen }, ...extra,
})

let s = openSession(deps())
await tick()
ok(/Find your level/.test(text()), 'a new player is offered a placement set')
await press(/Find your level/)
ok(/1 of 2/.test(text()), 'mixed puzzles, one at a time')
await move('a1a8')
await press(/Next/)
await move('e1d1') // wrong
ok(/Not quite|answer/i.test(text()), 'a wrong placement answer moves on without retries')
await press(/Next/)
ok(fresh.placed() && /Learn/.test(text()) && !/Find your level/.test(text()), 'then home, placed')
ok(/Lesson:/.test(text()) && /1\.5/.test(text()) && /Forks/.test(text()), 'home offers a lesson and shows real progress')

await press(/Lesson:/)
ok(/\?/.test(text()), 'the lesson opens with a question')
await press(/Try it/)
await press(/^Hint/)
ok(/attacked|checks/.test(text()), 'drills have the same hints')
s.close()
ok(!document.querySelector('.learn') && closed === 1, 'closes once')

// a multi-move drill
const solo = createProgress(memory(), () => day * 86_400_000)
solo.place([])
s = openSession(deps({ progress: solo, puzzles: async () => [fork] }))
await tick()
await press(/Lesson:/); await press(/Try it/)
await move('d5c7')
ok(/keep going/i.test(text()), 'the opponent replies and the puzzle goes on')
await move('c7a8')
ok(/Good/.test(text()) && solo.records().fork?.seen.at(-1)?.ok === true, 'and is counted when finished')
await press(/Next|Done/)
ok(/Lesson done|1 of 1/.test(text()), 'the lesson ends')
s.close()

// due mistakes and playing out
closed = 0
s = openSession(deps({ progress: solo, cards: [mistake], total: 1, latest: async () => mistake }))
await tick()
await press(/mistakes.*1 due/i)
ok(!!document.querySelector('.practice:not(.learn)') && /Qxe5/.test(text()), 'due mistakes use the practice panel')
await press(/Close/)
ok(!!document.querySelector('.learn') && closed === 0, 'and come back to the Learn screen')
await press(/mistakes.*1 due/i)
s.close()
ok(!document.querySelector('.review') && closed === 1, 'closing from outside closes both, once')
s = openSession(deps({ progress: solo, latest: async () => mistake }))
await tick()
await press(/Play it out/)
ok(played === queen && !document.querySelector('.review'), 'plays a mistake position out against the computer')

if (failed) process.exit(1)
console.log('SESSION TESTS PASSED')
