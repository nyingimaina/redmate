// From "the game is over" to the panel and back.
import { JSDOM } from 'jsdom'
import { createReviewController } from './controller'
import { createStore } from './store'
import type { GameRecord } from './record'
import type { Line } from './engine'
import type { GameEvent, PlyEvent } from '../core/types'

const dom = new JSDOM('<!doctype html><body><button id="b" hidden></button></body>')
Object.assign(globalThis, { window: dom.window, document: dom.window.document })

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }
const tick = () => new Promise((r) => setTimeout(r, 10))

const rows = new Map<string, GameRecord>()
const store = createStore({ all: async () => [...rows.values()], put: async (r) => { rows.set(r.id, structuredClone(r)) }, remove: async (id) => { rows.delete(id) } })
let engines = 0, closedEngines = 0, searches = 0, opened = 0, shut = 0, released = 0
let back: (() => void) | undefined
const button = document.getElementById('b') as HTMLButtonElement
const review = createReviewController({
  button, parent: document.body, store,
  board: () => ({ review: () => {}, setPosition: () => {}, pick: () => new Promise(() => {}) }),
  engine: () => { engines++; return { search: async (): Promise<Line[]> => { searches++; return [{ score: { cp: 0 }, pv: ['a2a3'] }] }, close: () => { closedEngines++ } } },
  onOpen: () => { opened++ }, onClose: () => { shut++ },
  onBack: (dismiss) => { back = dismiss; return () => { released++ } },
})
const ply = (from: string, to: string) => ({ kind: 'ply', from, to, boardAfter: {} }) as PlyEvent
const log: GameEvent[] = [ply('e2', 'e4'), ply('e7', 'e5'), { kind: 'gameover', result: 'w', reason: 'resignation', boardAfter: {} }]
const finished = { log, start: {}, sides: ['w' as const], opponent: 'AI' }

ok(button.hidden, 'no review while a game is on')
review.gameOver(finished)
await tick()
ok(!button.hidden && rows.size === 1, 'a finished game is saved and can be reviewed')
ok(engines === 0, 'the engine waits to be asked')
button.click(); button.click()
await tick()
ok(document.querySelectorAll('.review').length === 1 && engines === 1 && opened === 1, 'opens once')
ok([...rows.values()][0]!.review?.moves.length === 2, 'the grades are saved with the game')
back!()
ok(!document.querySelector('.review') && closedEngines === 1 && shut === 1 && released === 1, 'back closes it and frees the engine')
const before = searches
button.click()
await tick()
ok(searches === before && !!document.querySelector('.review [data-ply]'), 'reopening does not analyse again')
review.reset()
ok(!document.querySelector('.review') && button.hidden && closedEngines === 2, 'a new game puts it all away')
review.gameOver({ ...finished, log: [log[2]!] })
ok(button.hidden, 'a game with no moves has nothing to review')

if (failed) process.exit(1)
console.log('CONTROLLER TESTS PASSED')
