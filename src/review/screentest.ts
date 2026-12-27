// The review panel, in a simulated page, with a pretend board and engine.
import { JSDOM } from 'jsdom'
import { openReview, type ReviewBoard, type ReviewDeps } from './screen'
import { fensOf } from './position'
import type { MoveReview, Review } from './analyse'
import type { LegalMove } from '../core/types'

const dom = new JSDOM('<!doctype html><body></body>')
Object.assign(globalThis, { window: dom.window, document: dom.window.document })

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }
const tick = () => new Promise((r) => setTimeout(r, 0))
const root = () => document.querySelector<HTMLElement>('.review')
const text = () => root()?.textContent ?? ''
const press = async (label: RegExp) => {
  const b = [...document.querySelectorAll<HTMLButtonElement>('.review button')].find((x) => label.test(x.textContent ?? ''))
  b?.click()
  await tick()
  return !!b
}

const shown: (string | undefined)[] = []
let choose: (m: LegalMove) => void = () => {}, asked: LegalMove[] = []
const board: ReviewBoard = {
  review: (past) => { shown.push(past ? `${past.from ?? ''}${past.to ?? ''}` : undefined) },
  setPosition: () => { shown.push('set') },
  pick: (legal) => new Promise((r) => { asked = legal; choose = r }),
}
const mv = (ply: number, uci: string, san: string, mark: MoveReview['mark'], better: string[] = [], reply: string[] = []): MoveReview =>
  ({ ply, mover: ply % 2 ? 'w' : 'b', uci, san, mark, lost: 0, reply, better: better.map((u) => ({ score: { cp: 0 }, pv: [u] })) })
const game = { moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6'] }
const review: Review = { engine: 'x', nodes: 1, turningPoints: [3], moves: [mv(1, 'e2e4', 'e4', 'positive'), mv(2, 'e7e5', 'e5', 'neutral'), mv(3, 'd1h5', 'Qh5', 'mistake', ['g1f3'], ['b8c6']), mv(4, 'b8c6', 'Nc6', 'neutral')] }

let finish: (r: Review) => void = () => {}, fail: (e: Error) => void = () => {}, signal: AbortSignal | undefined, closed = 0, good = false
const deps = (): ReviewDeps => ({
  parent: document.body, board, game, boards: fensOf(game).map(() => ({})), sides: ['w'],
  analyse: (onProgress, s) => { signal = s; onProgress(1, 4); return new Promise((res, rej) => { finish = res; fail = rej }) },
  assess: async () => good,
  onClose: () => { closed++ },
})

const screen = openReview(deps())
ok(/1 of 4/.test(text()), 'shows progress while analysing')
finish(review)
await tick()
ok(/e4/.test(text()) && /Turning point/i.test(text()), 'opens with a summary')
ok(document.querySelectorAll('.review [data-ply]').length === 4, 'lists every move')
ok(document.querySelector('.review [data-ply="3"]')!.getAttribute('data-mark') === 'mistake', 'with its mark')

document.querySelector<HTMLButtonElement>('.review [data-ply="1"]')!.click()
ok(shown.at(-1) === 'e2e4' && !/Find a better move/.test(text()), 'a good move is shown on the board, with nothing to retry')

document.querySelector<HTMLButtonElement>('.review [data-ply="3"]')!.click()
ok(!/Nf3/.test(text()), 'the answer is hidden until you have tried')
ok(await press(/Find a better move/) && asked.some((m) => m.from === 'g1' && m.to === 'f3') && shown.at(-1) === 'set', 'the board takes your try from before the move')
choose({ from: 'a2', to: 'a3' })
await tick(); await tick()
ok(/not quite/i.test(text()), 'a weak try is told so')
good = true
await press(/Try again/)
choose({ from: 'g1', to: 'f3' })
await tick(); await tick()
ok(/good/i.test(text()) && /Nf3/.test(text()), 'a good try is praised and the answer shown')
await press(/What happens/)
ok(shown.at(-1) === 'd1h5', 'plays the move you made')
await press(/Next/)
ok(shown.at(-1) === 'b8c6', 'then the punishment')

screen.close()
ok(!root() && closed === 1 && shown.at(-1) === undefined && !!signal?.aborted, 'closing removes the panel, restores the board and stops the engine work')
screen.close()
ok(closed === 1, 'closing twice does nothing')

openReview(deps())
fail(new Error('boom'))
await tick()
ok(/could not/i.test(text()), 'says so when the analysis fails')
await press(/Close/)
ok(!root(), 'and can be closed')

const early = openReview(deps())
early.close()
finish(review)
await tick()
ok(!root(), 'a late answer does not reopen it')

const why = { kind: 'hanging' as const, what: 'Your queen on h5 could be taken.' }
const taught: Review = { ...review, moves: review.moves.map((m) => (m.ply === 3 ? { ...m, why } : m)) }
openReview({ ...deps(), analyse: async () => taught })
await tick()
ok(/Habits to work on/.test(text()) && /Pieces left hanging/.test(text()), 'the summary names the kind of mistake')
document.querySelector<HTMLButtonElement>('.review [data-ply="3"]')!.click()
ok(!/could be taken/.test(text()), 'the explanation does not give the game away before you try')
await press(/Show answer/)
ok(/could be taken/.test(text()) && /Before you let go/.test(text()), 'then says what happened and how to avoid it')

if (failed) process.exit(1)
console.log('SCREEN TESTS PASSED')
