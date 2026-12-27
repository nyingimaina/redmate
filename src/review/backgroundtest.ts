// A finished game is analysed without being asked, and the review panel picks up from there.
import { JSDOM } from 'jsdom'
import { createBackgroundReview } from './background'
import { createReviewController } from './controller'
import { createStore } from './store'
import { openMovesFromStatus } from '../ui/movesfromstatus'
import type { GameRecord } from './record'
import type { Line } from './engine'
import type { GameEvent, PlyEvent } from '../core/types'

const dom = new JSDOM('<!doctype html><body><button id="b" hidden></button><div id="box"><div class="bc-status"><i>White to move</i></div></div><button id="m"></button></body>')
Object.assign(globalThis, { window: dom.window, document: dom.window.document })

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }
const tick = () => new Promise((r) => setTimeout(r, 25))

const rows = new Map<string, GameRecord>()
let saves = 0
const games = createStore({ all: async () => [...rows.values()], put: async (r) => { saves++; rows.set(r.id, structuredClone(r)) }, remove: async (id) => { rows.delete(id) } })
let made = 0, closed = 0, searches = 0, broken = false
let gate: Promise<void> = Promise.resolve()
const factory = () => {
  made++
  return {
    search: async (): Promise<Line[]> => { await gate; if (broken) throw new Error('boom'); searches++; return [{ score: { cp: 0 }, pv: ['a2a3'] }] },
    close: () => { closed++ },
  }
}
const busy: boolean[] = []
const bg = createBackgroundReview({ engine: factory, nodes: 50_000, onBusy: (b) => busy.push(b) })
const store = bg.store(games)
const record = (id: string, moves = ['e2e4', 'e7e5']): GameRecord => ({ id, date: 1, sides: ['w'], opponent: 'AI', moves, result: 'w', reason: 'resignation' })

await store.save(record('a'))
await tick()
ok(rows.get('a')!.review?.moves.length === 2, 'a saved game is analysed without being asked')
ok(busy.join() === 'true,false' && made === 1 && closed === 1, 'it says while it works, then frees the engine')
const n = saves
await store.save(rows.get('a')!)
await tick()
ok(saves === n + 1 && made === 1, 'an analysed game is not analysed again')

broken = true
const warn = console.warn
console.warn = () => {}
await store.save(record('b', ['d2d4']))
await tick()
console.warn = warn
ok(!rows.get('b')!.review && busy.at(-1) === false && closed === 2, 'a failed engine saves nothing and stops saying it works')
broken = false

// the panel, opened while the work is still going on
let release = () => {}
gate = new Promise((r) => { release = r })
const button = document.getElementById('b') as HTMLButtonElement
const review = createReviewController({
  button, parent: document.body, store,
  board: () => ({ review: () => {}, setPosition: () => {}, pick: () => new Promise(() => {}) }),
  engine: bg.engine, onOpen: () => {}, onClose: () => {}, onBack: () => () => {},
})
const ply = (from: string, to: string) => ({ kind: 'ply', from, to, boardAfter: {} }) as PlyEvent
const log: GameEvent[] = [ply('g1', 'f3'), ply('g8', 'f6'), { kind: 'gameover', result: 'w', reason: 'resignation', boardAfter: {} }]
searches = 0
review.gameOver({ log, start: {}, sides: ['w'], opponent: 'AI' })
await tick()
button.click()
await tick()
ok(/Analysing/.test(document.querySelector('.review')!.textContent!), 'opened early, it shows the analysis running')
release()
await tick(); await tick()
ok(!!document.querySelector('.review [data-ply]') && searches === 2, // the opening position was answered for an earlier game
  `and each position is searched once between the two (${searches})`)
const open = closed
review.reset()
await tick()
ok(closed === open + 1, 'closing the panel lets the engine go')

// ---- the move list, from the line under the board
let opened = 0
document.getElementById('m')!.addEventListener('click', () => opened++)
openMovesFromStatus(document.getElementById('box')!, document.getElementById('m')!)
;(document.querySelector('.bc-status i') as HTMLElement).click()
document.getElementById('box')!.click()
ok(opened === 1, 'tapping the status line opens the move list, and only that')

if (failed) process.exit(1)
console.log('BACKGROUND TESTS PASSED')
