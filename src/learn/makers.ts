// Positions the puzzle database cannot supply, built at random and kept only if the rules bear them out.
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import { gain, VALUE } from '../review/exchange'
import type { Puzzle } from './puzzles'
import type { SkillId } from './skills'

type Random = () => number
type Placed = [PieceSymbol, Color]

const square = (rnd: Random, pawn = false) =>
  `${'abcdefgh'[Math.floor(rnd() * 8)]}${pawn ? 2 + Math.floor(rnd() * 6) : 1 + Math.floor(rnd() * 8)}` as Square

/** A legal position with White to move, or nothing. */
function scatter(pieces: Placed[], rnd: Random): Chess | undefined {
  const chess = new Chess()
  chess.clear()
  for (const [type, color] of pieces) {
    const at = square(rnd, type === 'p')
    if (chess.get(at)) return
    chess.put({ type, color }, at)
  }
  const black = chess.board().flat().find((p) => p?.type === 'k' && p.color === 'b')!.square
  if (chess.isAttacked(black, 'w')) return // covers adjacent kings too
  try {
    return new Chess(chess.fen())
  } catch {
    return
  }
}

const pick = <T>(list: T[], rnd: Random) => list[Math.floor(rnd() * list.length)]!
const after = (chess: Chess, san: string) => { const next = new Chess(chess.fen()); next.move(san); return next }
/** The most material the side to move can win anywhere. */
const loot = (chess: Chess) => Math.max(0, ...chess.board().flat().filter((p) => p && p.color !== chess.turn()).map((p) => gain(chess.fen(), p!.square)))

function make(skill: SkillId, count: number, rnd: Random, build: () => { fen: string; good: string[] } | undefined): Puzzle[] {
  const out: Puzzle[] = []
  const had = new Set<string>()
  for (let tries = 0; out.length < count && tries < count * 4000; tries++) {
    const found = build()
    if (!found || had.has(found.fen)) continue
    had.add(found.fen)
    out.push({ id: `${skill}-${out.length}-${found.fen.split(' ')[0]}`, skill, rating: 600, ...found, line: [found.good[0]!] })
  }
  return out
}

const KINGS: Placed[] = [['k', 'w'], ['k', 'b']]
const ARMY: PieceSymbol[] = ['q', 'r', 'b', 'n']

export const safeCapture = (count: number, rnd: Random) => make('safeCapture', count, rnd, () => {
  const chess = scatter([...KINGS, [pick(ARMY, rnd), 'w'], [pick(ARMY, rnd), 'w'], [pick(ARMY, rnd), 'b'], [pick(ARMY, rnd), 'b'], ['p', 'b']], rnd)
  if (!chess || chess.inCheck()) return
  const takes = chess.moves({ verbose: true }).filter((m) => m.captured)
  if (takes.length < 2) return
  const winning = takes.filter((m) => VALUE[m.captured!]! - gain(after(chess, m.san).fen(), m.to) > 0)
  if (winning.length !== 1) return
  return { fen: chess.fen(), good: [winning[0]!.lan] }
})

export const saveAttacked = (count: number, rnd: Random) => make('defend', count, rnd, () => {
  const chess = scatter([...KINGS, [pick(['q', 'r'] as PieceSymbol[], rnd), 'w'], ['p', 'w'], [pick(['b', 'n'] as PieceSymbol[], rnd), 'b'], ['p', 'b']], rnd)
  if (!chess || chess.inCheck()) return
  // Something of yours must really be hanging: pass, and see what they could take.
  const passed = chess.fen().split(' ')
  passed[1] = 'b'
  passed[3] = '-'
  if (loot(new Chess(passed.join(' '))) < 2) return
  const moves = chess.moves({ verbose: true })
  const safe = moves.filter((m) => loot(after(chess, m.san)) === 0)
  if (!safe.length || safe.length > moves.length / 3) return
  return { fen: chess.fen(), good: safe.map((m) => m.lan) }
})

export const escapeCheck = (count: number, rnd: Random) => make('escapeCheck', count, rnd, () => {
  const chess = scatter([...KINGS, [pick(['q', 'r', 'b'] as PieceSymbol[], rnd), 'w'], [pick(ARMY, rnd), 'b'], ['p', 'w'], ['p', 'w']], rnd)
  if (!chess || !chess.inCheck()) return
  const moves = chess.moves({ verbose: true })
  // Good: nothing is lost by it, counting what it captures.
  const good = moves.filter((m) => (m.captured ? VALUE[m.captured]! : 0) >= loot(after(chess, m.san)))
  if (!good.length || good.length === moves.length) return
  return { fen: chess.fen(), good: good.map((m) => m.lan) }
})

export const noStalemate = (count: number, rnd: Random) => make('stalemate', count, rnd, () => {
  const chess = scatter([...KINGS, [pick(['q', 'r'] as PieceSymbol[], rnd), 'w']], rnd)
  if (!chess || chess.inCheck()) return
  const moves = chess.moves({ verbose: true })
  const mates = moves.filter((m) => after(chess, m.san).isCheckmate())
  if (!mates.length || !moves.some((m) => after(chess, m.san).isStalemate())) return
  return { fen: chess.fen(), good: mates.map((m) => m.lan) }
})
