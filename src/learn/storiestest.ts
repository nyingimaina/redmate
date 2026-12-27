// The stories: their moves are real, their claims have sources, and the shelf remembers what was finished.
import { statSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { Chess } from 'chess.js'
import { PARTS, readStories, STORIES } from './stories'
import { openSession } from './session'
import { createProgress } from './progress'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }
const tick = () => new Promise((r) => setTimeout(r, 15))

const replay = (id: string) => {
  const story = STORIES.find((s) => s.id === id)!
  const chess = new Chess(story.fen)
  for (const san of story.moves) chess.move(san) // throws on a wrong move
  return chess
}
ok(PARTS.every((p) => STORIES.some((s) => s.part === p)), 'one story each for openings, middlegame and endings')
ok(STORIES.every((s) => { try { replay(s.id); return true } catch { return false } }), 'every move in every story is legal')
ok(STORIES.every((s) => s.tale.length >= 2 && s.idea.length > 30 && s.sources.every((u) => u.startsWith('https://')) && s.sources.length), 'each has a tale, one idea and its sources')
ok(replay('opera').isCheckmate(), 'the Opera Game ends in mate')
ok(replay('lucena').history().at(-1) === 'Rb4', 'the Lucena line ends with the bridge')

const pictured = STORIES.filter((s) => s.picture)
ok(pictured.some((s) => s.id === 'opera') && pictured.every((s) => statSync(`public/${s.picture!.src}`).size < 200_000 && s.picture!.alt && s.picture!.credit), 'pictures ship with the app, small, described and credited')

const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://x.test/' })
Object.assign(globalThis, { window: dom.window, document: dom.window.document, MutationObserver: dom.window.MutationObserver, localStorage: dom.window.localStorage })
const shown: string[] = []
const board = {
  review: (p?: { from?: string; to?: string }) => { shown.push(p ? `${p.from ?? ''}${p.to ?? ''}` : 'live') },
  setPosition: () => {}, orient: () => {}, pick: () => new Promise<never>(() => {}),
}
const progress = createProgress(localStorage)
progress.place([])
let played = ''
const open = () => openSession({
  parent: document.body, board, cards: [], total: 0, now: () => 0, isGood: async () => false, save: async () => {}, onClose: () => {},
  progress, puzzles: async () => [], measure: async () => undefined, latest: async () => undefined, playOut: (fen) => { played = fen },
})
const text = () => document.querySelector('.learn')?.textContent ?? ''
const press = async (label: RegExp) => { const b = [...document.querySelectorAll('button')].find((x) => label.test(x.textContent ?? '')); b?.click(); await tick(); return !!b }

let session = open()
await tick()
await press(/^Stories/)
ok(PARTS.every((p) => text().includes(p)) && /Opera/.test(text()), 'the shelf lists them by part')
await press(/Italian/)
ok(text().includes(STORIES[0]!.tale[0]!) && !text().includes(STORIES[0]!.idea), 'a story opens with its tale, the idea held back')
await press(/Next move/)
ok(shown.at(-1) === 'e2e4' && /1\. e4/.test(text()), 'moves play one tap at a time')
await press(/Back one/)
ok(!/1\. e4/.test(text()), 'and can be taken back')
for (let i = 0; i < 40; i++) if (!(await press(/Next move/))) break
ok(text().includes(STORIES[0]!.idea) && readStories().includes('italian'), 'the idea comes at the end, and it is marked as read')
await press(/All stories/)
ok(/\u2713 /.test(text()), 'the shelf shows what has been read')

await press(/Opera/)
ok(document.querySelector('.story-picture img')?.getAttribute('src') === 'stories/morphy.jpg', 'the story shows its picture')
await press(/All stories/)
await press(/Lucena/)
await press(/Play it out/)
ok(played.startsWith('1K6/1P1k4') && !document.querySelector('.learn'), 'an ending can be played out against the computer')
session = open(); await tick()
await press(/^Stories/); await press(/Back$/)
ok(/Where you stand/.test(text()), 'and the shelf leads back')
session.close()

if (failed) process.exit(1)
console.log('STORIES TESTS PASSED')
