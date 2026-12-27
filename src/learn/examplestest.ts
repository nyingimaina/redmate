// One worked position per lesson, and the rules bear out what each caption says.
import { JSDOM } from 'jsdom'
import { Chess, type Square } from 'chess.js'
import { EXAMPLES } from './examples'
import { openSession } from './session'
import { createProgress } from './progress'
import { SKILLS, type SkillId } from './skills'
import { gain } from '../review/exchange'
import { split } from '../review/position'
import type { Puzzle } from './puzzles'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }
const tick = () => new Promise((r) => setTimeout(r, 15))

const play = (id: SkillId) => {
  const before = new Chess(EXAMPLES[id].fen)
  const after = new Chess(EXAMPLES[id].fen)
  const move = after.move(split(EXAMPLES[id].move))
  return { before, after, move }
}
ok(SKILLS.every((s) => { try { return !!play(s.id).move && EXAMPLES[s.id].caption.length > 20 } catch { return false } }), 'every skill has a legal example with words to it')
ok(SKILLS.every((s) => new Chess(EXAMPLES[s.id].fen).turn() === 'w'), 'all seen from the same side')

const recaptures = (c: Chess, to: string) => c.moves({ verbose: true }).filter((m) => m.to === to)
const h = play('hanging')
ok(!!h.move.captured && !recaptures(h.after, h.move.to).length, 'hanging: a capture nothing can answer')
const s = play('safeCapture')
const others = s.before.moves({ verbose: true }).filter((m) => m.captured && m.lan !== EXAMPLES.safeCapture.move)
ok(!recaptures(s.after, s.move.to).length && others.some((m) => recaptures(new Chess(m.after), m.to).length), 'safe capture: one capture is free, another is answered')
const d = play('defend')
ok(d.before.isAttacked(d.move.from, 'b') && !d.after.isAttacked(d.move.to, 'b'), 'defend: from attacked to safe')
ok(play('mate1').after.isCheckmate() && play('backRank').after.isCheckmate() && play('stalemate').after.isCheckmate(), 'the mates are mates')
const trap = new Chess(EXAMPLES.stalemate.fen)
trap.move('Qf7')
ok(trap.isStalemate(), 'and the slip the caption warns of is stalemate')
const e = play('escapeCheck')
ok(e.before.inCheck() && !!e.move.captured, 'escape: out of check by taking the checker')
const f = play('fork')
const hit = f.after.board().flat().filter((p) => p && p.color === 'b' && f.after.attackers(p.square, 'w').includes(f.move.to))
ok(f.after.inCheck() && hit.length === 2, 'fork: two pieces at once')
const pin = play('pin')
ok(!pin.after.moves({ verbose: true }).some((m) => m.piece === 'n'), 'pin: the knight cannot move')
const skewer = play('skewer')
ok(skewer.after.inCheck() && skewer.after.moves({ verbose: true }).every((m) => m.piece === 'k'), 'skewer: the king must step aside')
const disc = play('discovered')
ok(disc.after.inCheck() && disc.after.attackers('e8' as Square, 'w').includes('e1' as Square), 'discovered: check, and the rook now sees the queen')
const t = play('trapped')
const escapes = t.after.moves({ verbose: true }).filter((m) => m.piece === 'b')
ok(escapes.every((m) => recaptures(new Chess(m.after), m.to).length > 0) && gain(EXAMPLES.trapped.fen.replace(' w ', ' w '), 'a2') === 0 && t.after.isAttacked('b1' as Square, 'w'), 'trapped: every square it can reach is covered')

// ---- shown in the lesson
const dom = new JSDOM('<!doctype html><body></body>')
Object.assign(globalThis, { window: dom.window, document: dom.window.document, MutationObserver: dom.window.MutationObserver })
const shown: string[] = []
const board = {
  review: (p?: { from?: string; to?: string }) => { shown.push(p ? `${p.from}${p.to}` : 'live') },
  setPosition: () => {}, orient: (c: string) => { shown.push(`orient ${c}`) }, pick: () => new Promise<never>(() => {}),
}
const store = new Map<string, string>()
const progress = createProgress({ getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, v) } })
progress.place([])
const fork: Puzzle = { id: 'f', skill: 'fork', rating: 800, fen: EXAMPLES.fork.fen, good: ['d5c7'], line: ['d5c7'] }
const session = openSession({
  parent: document.body, board, cards: [], total: 0, now: () => 0, isGood: async () => false, save: async () => {}, onClose: () => {},
  progress, puzzles: async () => [fork], measure: async () => undefined, latest: async () => undefined, playOut: () => {},
})
const press = async (label: RegExp) => { [...document.querySelectorAll('button')].find((b) => label.test(b.textContent ?? ''))?.click(); await tick() }
await tick()
await press(/Lesson:/)
const text = () => document.querySelector('.learn')!.textContent!
ok(text().includes(EXAMPLES.fork.caption) && shown.at(-1) === 'd5c7', 'the lesson puts its example on the board')
await press(/Play the move/)
ok(shown.at(-1) === 'd5c7' && /Show it again/.test(text()), 'and plays it on request')
await press(/Show it again/)
ok(/Play the move/.test(text()), 'and back')
await press(/Try it/)
ok(!text().includes(EXAMPLES.fork.caption), 'then the drills, without it')
session.close()

if (failed) process.exit(1)
console.log('EXAMPLES TESTS PASSED')
