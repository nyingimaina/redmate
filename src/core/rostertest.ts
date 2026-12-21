import { generateRoster, CULTURES, MAX_PER_CULTURE_PER_SIDE } from './roster'
import { Game } from './game'
import { bestMove } from './ai'
import { AITransport } from '../transport/ai'
import type { BoardState, GameEvent, LegalMove, Presenter, Color } from './types'

function assert(c: unknown, msg: string) {
  if (!c) { console.error('FAIL:', msg); process.exit(1) }
  console.log('ok  -', msg)
}

// Determinism
const a = generateRoster(12345), b = generateRoster(12345), c = generateRoster(54321)
assert(JSON.stringify(a) === JSON.stringify(b), 'same seed -> identical roster on every client')
assert(JSON.stringify(a) !== JSON.stringify(c), 'different seed -> different roster')
assert(Object.keys(a.characters).length === 32 && Object.keys(a.bySquare).length === 32, '32 characters, one per starting square')

// Balance across many seeds
let african = 0, total = 0
const seen = new Set<string>()
let maxCulture = 0, pawnsOk = true, backOk = true, genderMix = 0
for (let s = 1; s <= 400; s++) {
  const r = generateRoster(s * 7919)
  assert_quiet: {
    const wg = r.pawnGender.w, bg = r.pawnGender.b
    if (wg === bg) pawnsOk = false
    if (wg === 'f') genderMix++
    for (const col of ['w', 'b'] as Color[]) {
      const mine = Object.values(r.characters).filter((x) => x.color === col)
      if (!mine.filter((x) => x.baseType === 'p').every((x) => x.gender === r.pawnGender[col])) pawnsOk = false
      const back = mine.filter((x) => x.baseType !== 'p')
      if (back.filter((x) => x.gender === 'f').length !== 4) backOk = false
      const counts = new Map<string, number>()
      for (const x of mine) counts.set(x.culture, (counts.get(x.culture) ?? 0) + 1)
      maxCulture = Math.max(maxCulture, ...counts.values())
    }
  }
  for (const ch of Object.values(r.characters)) {
    total++; if (ch.region === 'africa') african++
    seen.add(ch.culture)
  }
}
const share = african / total
assert(pawnsOk, 'pawns: one side all female, the other all male (every seed)')
assert(Math.abs(genderMix - 200) < 50, `seed decides which side is female (${genderMix}/400 white-female)`)
assert(backOk, 'back rank: exactly 4 women and 4 men per side (every seed)')
assert(maxCulture <= MAX_PER_CULTURE_PER_SIDE, `no culture exceeds ${MAX_PER_CULTURE_PER_SIDE} per side (max seen ${maxCulture})`)
assert(share > 0.5 && share < 0.62, `African share ${(share * 100).toFixed(1)}% (target: slight majority, 50-62%)`)
assert(seen.size === CULTURES.length, `all ${CULTURES.length} cultures appear`)

// Identity tracking through a real game
class Headless implements Presenter {
  events: GameEvent[] = []
  init() {}
  setPosition(_b: BoardState) {}
  async play(e: GameEvent) { this.events.push(e) }
  skip() {}
  setStatus() {}
  async pickMove(_l: LegalMove[], _t: unknown, fen: string) { return bestMove(fen, 1)! }
}
const p = new Headless()
const g = new Game({ seats: { w: 'local', b: 'remote' }, presenter: p, transport: new AITransport(1, 0), seed: 424242, maxPlies: 120 })
await g.run(); g.stop()
const dead = new Set<string>()
let ok = true, promos = 0
for (const e of p.events) {
  if (e.kind !== 'ply') continue
  const ids = new Set<string>()
  for (const [, pc] of Object.entries(e.boardAfter)) {
    const ch = pc.id ? g.roster.characters[pc.id] : undefined
    if (!ch || ch.color !== pc.color || ids.has(pc.id!) || dead.has(pc.id!)) ok = false
    if (ch && ch.baseType !== pc.type) { if (ch.baseType === 'p') promos++; else ok = false }
    if (pc.id) ids.add(pc.id)
  }
  if (e.captured?.victimId) dead.add(e.captured.victimId)
}
assert(ok, `identities stay consistent over ${p.events.length} plies (${dead.size} deaths, ${promos} promoted-pawn boards)`)
assert(p.events.filter((e) => e.kind === 'ply' && e.captured).every((e) => e.kind === 'ply' && e.attackerId && e.captured!.victimId), 'every capture carries attacker and victim identity')
console.log('ROSTER TESTS PASSED')
process.exit(0)
