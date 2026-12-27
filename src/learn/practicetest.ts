// The practice panel, the hint ladder over the review, and how practice borrows the board.
import { JSDOM } from 'jsdom'
import { openPractice, type PracticeDeps } from './practice'
import { attachHintLadder } from './ladder'
import { attachPractice } from './attach'
import { newCard, type Card } from './schedule'
import type { LegalMove } from '../core/types'

const dom = new JSDOM('<!doctype html><body><button id="p"></button></body>')
Object.assign(globalThis, { window: dom.window, document: dom.window.document, MutationObserver: dom.window.MutationObserver })

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }
const tick = () => new Promise((r) => setTimeout(r, 5))
const text = () => document.querySelector('.practice')?.textContent ?? ''
const press = async (label: RegExp) => {
  const b = [...document.querySelectorAll<HTMLButtonElement>('.review button')].find((x) => label.test(x.textContent ?? ''))
  b?.click()
  await tick()
  return !!b
}

let choose: (m: LegalMove) => void = () => {}
const seen: string[] = []
const board = {
  review: (p?: { from?: string; to?: string }) => { seen.push(p ? `${p.from ?? ''}${p.to ?? ''}` : 'live') },
  setPosition: () => { seen.push('set') },
  pick: () => new Promise<LegalMove>((r) => { choose = r }),
  orient: (c: string) => { seen.push(`orient ${c}`) },
}
const move = async (from: string, to: string) => { choose({ from, to }); await tick() }

const queen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3'
const card = (id: string): Card => ({ ...newCard({ fen: queen, played: 'h5e5', good: ['f1c4'], skill: 'hanging' }, 0), id })
const saved: Card[] = []
let closed = 0
const deps = (cards: Card[], extra: Partial<PracticeDeps> = {}): PracticeDeps => ({
  parent: document.body, board, cards, total: cards.length, now: () => 86_400_000 * 10,
  isGood: async (c, uci) => c.good.includes(uci), save: async (c) => { saved.push(c) }, onClose: () => { closed++ }, ...extra,
})

// ---- a clean solve
let s = openPractice(deps([card('a'), card('b')]))
ok(/1 of 2/.test(text()) && /Qxe5\+/.test(text()) && !/Bc4/.test(text()), 'shows the mistake, not the answer')
ok(seen.includes('orient w') && seen.at(-1) === 'set', 'sets the position from your side')
await move('f1', 'c4')
ok(/Good/.test(text()) && /Before you let go/.test(text()) && saved.at(-1)?.step === 1, 'a first-try solve moves the card up, with the lesson')

// ---- hints, a miss, then the answer
await press(/Next/)
ok(/2 of 2/.test(text()), 'goes on to the next')
await press(/^Hint/)
ok(/attacked|checks and captures/.test(text()), 'first hint: the threats')
await press(/^Hint/)
ok(/bishop on f1/.test(text()) && !(await press(/^Hint/)), 'second hint: the piece, and no more')
const before = saved.length
await move('b1', 'c3')
ok(/Not quite/.test(text()) && saved.length === before + 1 && saved.at(-1)!.misses === 1, 'a wrong try counts as a miss')
await press(/Try again/)
await move('f1', 'c4')
ok(/Good/.test(text()) && saved.length === before + 1, 'and a later success does not undo it')
await press(/Next/)
ok(/1 of 2 first try/.test(text()), 'sums up')
s.close()
ok(!document.querySelector('.practice') && closed === 1, 'closes')

s = openPractice(deps([card('c')]))
await press(/^Hint/)
await move('f1', 'c4')
ok(saved.at(-1)?.step === 0 && saved.at(-1)?.misses === 0, 'solved after a hint stays where it was')
s.close()
s = openPractice(deps([card('d')]))
await press(/^Hint/); await press(/^Hint/); await press(/Show answer/)
ok(/Bc4/.test(text()) && seen.at(-1) === 'f1c4' && saved.at(-1)?.misses === 1, 'showing the answer highlights it and counts as a miss')
s.close()
openPractice(deps([], { total: 0 })).close()
s = openPractice(deps([], { total: 0 }))
ok(/deck is empty/i.test(text()), 'says how cards get there')
s.close()
s = openPractice(deps([], { total: 3, next: 86_400_000 * 20 }))
ok(/Nothing due/i.test(text()), 'or when the next one is')
s.close()

// ---- the hint ladder over the review panel
const panel = document.createElement('section')
panel.className = 'review'
panel.innerHTML = '<div class="review-detail"></div><button data-ply="5" class="on"></button>'
document.body.appendChild(panel)
let answers = 0
const detail = panel.querySelector('.review-detail')!
const detach = attachHintLadder(document.body, (ply) => (ply === 5 ? { fen: queen, good: 'f1c4' } : undefined))
const offer = async () => {
  detail.textContent = ''
  const b = document.createElement('button')
  b.textContent = 'Show answer'
  b.addEventListener('click', () => { answers++ })
  detail.appendChild(b)
  await tick()
  return b
}
let b = await offer()
ok(b.textContent === 'Hint', 'the answer waits behind a hint')
b.click()
ok(answers === 0 && /attacked|captures/.test(detail.textContent!), 'the first tap helps without telling')
b.click()
ok(answers === 0 && /bishop on f1/.test(detail.textContent!) && b.textContent === 'Show answer', 'the second names the piece')
b.click()
ok(answers === 1, 'the third is the answer')
ok((await offer()).textContent === 'Show answer', 'hints already taken are not asked again')
panel.querySelector('[data-ply]')!.setAttribute('data-ply', '9')
ok((await offer()).textContent === 'Show answer', 'with nothing to hint about it stays as it was')
detach()
panel.remove()

// ---- borrowing the board from the game
const button = document.getElementById('p') as HTMLButtonElement
const log: string[] = []
let over = false, started = true, friend = false, agree = false
const attached = attachPractice({
  button, parent: document.body, board,
  deck: { all: async () => [card('z')], save: async () => {}, add: async () => {} },
  engine: () => ({ search: async () => [], close: () => log.push('engine closed') }),
  game: { over: () => over, started: () => started, withFriend: () => friend, stop: () => log.push('stop'), restart: () => log.push('restart'), restore: () => log.push('restore') },
  confirm: async () => agree, tell: () => log.push('told'), onOpen: () => log.push('open'), onClose: () => log.push('shut'), onBack: () => () => {},
  now: () => 86_400_000 * 10,
})
const click = async () => { log.length = 0; button.click(); await tick() }
await click()
ok(!document.querySelector('.practice') && !log.includes('stop'), 'a game in progress is not abandoned without a yes')
agree = true
await click()
ok(!!document.querySelector('.practice') && log.join() === 'stop,open', 'with a yes the game stops and practice opens')
log.length = 0
await press(/Close/)
ok(log.join() === 'engine closed,shut,restart', 'and a fresh game follows')
over = true; agree = false
await click()
await press(/Close/)
ok(log.includes('restore') && !log.includes('restart') && !log.includes('stop'), 'after a finished game, its board comes back')
over = false; friend = true
await click()
ok(!document.querySelector('.practice') && log.join() === 'told', 'never in the middle of a game with a friend')
friend = false; started = false
await click()
ok(!!document.querySelector('.practice'), 'no question before the first move')
log.length = 0
attached.abandon()
ok(!document.querySelector('.practice') && log.join() === 'engine closed,shut', 'a new game from elsewhere puts practice away and starts nothing of its own')
await click()
ok(!!document.querySelector('.practice'), 'and it can be opened again')

if (failed) process.exit(1)
console.log('PRACTICE TESTS PASSED')
