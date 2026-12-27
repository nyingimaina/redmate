import { answered, dueCards, nextDue, newCard, type Card } from './schedule'
import { cardsFrom } from './cards'
import { createDeck, withDeck, type CardBackend } from './deck'
import { hint } from './hints'
import type { GameRecord } from '../review/record'
import type { ExplainedReview, ExplainedMove } from '../review/explained'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }
const day = (d: number, h = 12) => new Date(2027, 0, d, h).getTime()
const queen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3'

// ---- the schedule
let c = newCard({ fen: queen, played: 'h5e5', good: ['f1c4'], skill: 'hanging' }, day(1, 22))
ok(c.due === day(2, 0) && c.step === 0, 'a new mistake comes back the next day, from midnight')
ok(!dueCards([c], day(1, 23)).length && dueCards([c], day(2, 1)).length === 1, 'not before it is due')
const gaps: number[] = []
let now = day(2)
for (let i = 0; i < 5; i++) { c = answered(c, 'solved', now); if (c.due === undefined) break; gaps.push(Math.round((c.due - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000)); now = c.due }
ok(gaps.join() === '3,7,16,35' && answered({ ...c, step: 4 }, 'solved', now).due === undefined, 'intervals widen, then the card is learned')
const up = { ...newCard({ fen: queen, played: 'h5e5', good: ['f1c4'] }, day(1)), step: 3 }
ok(answered(up, 'missed', day(9)).step === 0 && answered(up, 'missed', day(9)).due === day(10, 0), 'a miss starts it again')
ok(answered(up, 'hinted', day(9)).step === 3 && answered(up, 'hinted', day(9)).due === day(10, 0), 'solved with a hint does not move up')
const many = Array.from({ length: 14 }, (_, i): Card => ({ ...up, id: String(i), added: 100 - i, due: day(2, 0) }))
ok(dueCards(many, day(3)).length === 10 && dueCards(many, day(3))[0]!.id === '13', 'a session is capped, oldest mistakes first')
ok(nextDue([{ ...up, due: day(9, 0) }, { ...up, due: day(4, 0) }, { ...up, due: undefined }]) === day(4, 0) && nextDue([]) === undefined, 'knows when the next one is')

// ---- cards from a reviewed game
const mv = (ply: number, uci: string, mark: ExplainedMove['mark'], lost: number, better: string[]): ExplainedMove =>
  ({ ply, mover: ply % 2 ? 'w' : 'b', uci, san: uci, mark, lost, reply: [], better: better.map((u) => ({ score: { cp: 0 }, pv: [u] })), ...(ply === 5 ? { why: { kind: 'hanging' as const, what: 'x' } } : {}) })
const review: ExplainedReview = { engine: 'x', nodes: 1, turningPoints: [3, 5], moves: [mv(1, 'e2e4', 'neutral', 0, []), mv(2, 'e7e5', 'blunder', 0.5, ['c7c5']), mv(3, 'd1h5', 'mistake', 0.101, ['g1f3']), mv(4, 'b8c6', 'neutral', 0, []), mv(5, 'h5e5', 'blunder', 0.46, ['f1c4', 'h5d1'])] }
const record: GameRecord = { id: 'g', date: 1, sides: ['w'], opponent: 'AI', moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5e5'], result: 'b', reason: 'resignation', review }
const cards = cardsFrom(record, day(1))
ok(cards.length === 1 && cards[0]!.played === 'h5e5' && cards[0]!.good.join() === 'f1c4,h5d1' && cards[0]!.skill === 'hanging', 'only your clear errors become cards')
ok(cards[0]!.fen.startsWith('r1bqkbnr/pppp1ppp/2n5/4p2Q'), 'from the position before the move')
ok(cardsFrom({ ...record, review: undefined }, day(1)).length === 0, 'an unreviewed game gives none')

// ---- the deck
const memory = (): CardBackend => { const rows = new Map<string, Card>(); return { all: async () => [...rows.values()], put: async (x) => { rows.set(x.id, x) } } }
const deck = createDeck(memory())
await deck.add(cards)
await deck.save(answered(cards[0]!, 'solved', day(2)))
await deck.add(cards)
ok((await deck.all()).length === 1 && (await deck.all())[0]!.step === 1, 'the same mistake again keeps its progress')
let saved = 0
const games = { save: async (_r: GameRecord) => { saved++ }, list: async () => [], get: async () => undefined }
const fresh = createDeck(memory())
const watched = withDeck(games, fresh, () => day(1))
await watched.save({ ...record, review: undefined })
ok(saved === 1 && (await fresh.all()).length === 0 && !watched.reviewed(), 'saving a game still saves it')
await watched.save(record)
ok((await fresh.all()).length === 1 && watched.reviewed()?.id === 'g', 'and a reviewed one feeds the deck')
const broken = withDeck(games, createDeck({ all: async () => { throw new Error('full') }, put: async () => {} }), () => day(1))
await broken.save(record)
ok(saved === 3, 'a failing deck does not lose the game')

// ---- hints
const attacked = hint('4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1', 'e4c3', 1)
ok(/knight on e4 is attacked/i.test(attacked), 'first, what is under threat')
ok(/nothing of yours is attacked/i.test(hint('4k3/8/8/8/4N3/8/8/4K3 w - - 0 1', 'e4c3', 1)), 'or that nothing is')
ok(/check/i.test(hint('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1', 'e1e2', 1)), 'being in check comes first')
ok(/knight on e4/.test(hint('4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1', 'e4c3', 2)) && !/c3/.test(hint('4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1', 'e4c3', 2)), 'then which piece, not where')

if (failed) process.exit(1)
console.log('LEARN TESTS PASSED')
