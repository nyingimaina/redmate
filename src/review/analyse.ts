// Walk a finished game with the engine and grade every move.
import { Chess } from 'chess.js'
import type { Color } from '../core/types'
import { ENGINE_ID, type Line, type Searcher } from './engine'
import { betterOptions, grade, winChance, type Mark } from './grade'
import type { Score } from './uci'

export interface ReviewedGame { startFen?: string; moves: string[] }

export interface MoveReview {
  ply: number
  mover: Color
  uci: string
  san: string
  mark: Mark
  /** Share of the winning chance given away, 0..1. */
  lost: number
  /** Better moves, each with the line that follows. */
  better: Line[]
  /** The engine's answer to the move played: how it gets punished. */
  reply: string[]
}

export interface Review {
  engine: string
  nodes: number
  moves: MoveReview[]
  /** Plies worth teaching: the reviewed side's worst, at most three, in game order. */
  turningPoints: number[]
}

export interface AnalyseOptions {
  nodes: number
  /** Whose moves can be turning points. */
  sides: Color[]
  onProgress?: (done: number, total: number) => void
  signal?: AbortSignal
}

export class AnalysisCancelled extends Error {
  constructor() { super('analysis cancelled') }
}

const RECHECK = 4
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

export function positionCommand(game: ReviewedGame, plies: number): string {
  const from = game.startFen ? `fen ${game.startFen}` : 'startpos'
  return plies ? `${from} moves ${game.moves.slice(0, plies).join(' ')}` : from
}

/** Everything about each move that the rules alone can say. Throws on an illegal game. */
function replay(game: ReviewedGame) {
  const chess = new Chess(game.startFen)
  return game.moves.map((uci) => {
    const legal = chess.moves({ verbose: true })
    const move = legal.find((m) => m.lan === uci)
    if (!move) throw new Error(`illegal move in game: ${uci}`)
    chess.move(move.san)
    const taken = move.captured
    return {
      uci,
      san: move.san,
      mover: move.color as Color,
      legal: legal.length,
      winsMaterial: !!taken && (VALUE[taken]! > VALUE[move.piece]! || !chess.isAttacked(move.to, chess.turn())),
      simple: new Set(legal.filter((m) => /[x+#]/.test(m.san)).map((m) => m.lan)),
      /** The score of a finished position, for the side that moved; undefined while the game goes on. */
      ended: chess.isCheckmate() ? ({ mate: 1 } as Score) : chess.isGameOver() ? ({ cp: 0 } as Score) : undefined,
    }
  })
}

const flip = (s: Score): Score => ('mate' in s ? { mate: -s.mate } : { cp: -s.cp })

export async function analyse(game: ReviewedGame, engine: Searcher, o: AnalyseOptions): Promise<Review> {
  const plies = replay(game)
  const check = () => { if (o.signal?.aborted) throw new AnalysisCancelled() }
  const search = async (index: number, nodes: number) => {
    check()
    const lines = await engine.search(positionCommand(game, index), nodes)
    check()
    if (!lines.length) throw new Error('the engine gave no answer')
    return lines
  }

  const judge = (i: number, before: Line[], next: Line[] | undefined): MoveReview => {
    const p = plies[i]!
    const after = p.ended ?? flip(next![0]!.score)
    const { mark, lost } = grade({ played: p.uci, ply: i + 1, legal: p.legal, before, after, winsMaterial: p.winsMaterial })
    const better = mark === 'positive' || lost < 0.02 ? [] : betterOptions(before, p.uci, winChance(after), (u) => p.simple.has(u))
    return { ply: i + 1, mover: p.mover, uci: p.uci, san: p.san, mark, lost, better, reply: next?.[0]?.pv ?? [] }
  }

  const moves: MoveReview[] = []
  let before = plies.length ? await search(0, o.nodes) : []
  for (let i = 0; i < plies.length; i++) {
    const next = plies[i]!.ended ? undefined : await search(i + 1, o.nodes)
    moves.push(judge(i, before, next))
    before = next ?? []
    o.onProgress?.(i + 1, plies.length)
  }

  // Marks near a boundary wobble with depth, so anything flagged gets a harder second look.
  for (let i = 0; i < moves.length; i++) {
    if (moves[i]!.mark === 'neutral' || moves[i]!.mark === 'positive') continue
    const again = await search(i, o.nodes * RECHECK)
    moves[i] = judge(i, again, plies[i]!.ended ? undefined : await search(i + 1, o.nodes * RECHECK))
  }

  const turningPoints = moves
    .filter((m) => o.sides.includes(m.mover) && (m.mark === 'mistake' || m.mark === 'blunder'))
    .sort((a, b) => b.lost - a.lost)
    .slice(0, 3)
    .map((m) => m.ply)
    .sort((a, b) => a - b)
  return { engine: ENGINE_ID, nodes: o.nodes, moves, turningPoints }
}
