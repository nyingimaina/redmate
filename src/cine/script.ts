// The ending as data: which piece delivers it, when things happen, and the physics of stone falling.
// No graphics here, so it can be tested, and two devices with the same position play the same film.
import { Chess } from 'chess.js'
import type { BoardState, Color, GameEvent, PieceRef, PieceType, Square } from '../core/types'

/** `yield`: resigned or out of time, so no blow is struck. `draw`: nothing falls. */
export type Style = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'yield' | 'draw'
export interface Scene {
  style: Style
  board: BoardState
  /** The beaten king's square (for a draw, White's). */
  king: Square
  attacker?: Square
  winner: Color
  title: string
  line: string
  /** The winning move, when the film is to make it: the board has not shown it yet. */
  move?: Move
}
export interface Move {
  from: Square
  to: Square
  taken?: { type: PieceType; color: Color; square: Square }
  /** What set out, if it was a pawn that arrives as something else. */
  was?: PieceType
  rook?: { from: Square; to: Square }
}

const STYLE: Record<PieceType, Style> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'yield' }
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')
const colour = (c: Color) => (c === 'w' ? 'White' : 'Black')

export function kingSquare(board: BoardState, c: Color): Square {
  return (Object.entries(board).find(([, p]) => p.type === 'k' && p.color === c)?.[0] ?? (c === 'w' ? 'e1' : 'e8')) as Square
}

/** The piece that gives mate; the one that just moved, if it is among them. */
export function matingSquare(board: BoardState, loser: Color, last?: Square): Square | undefined {
  const chess = new Chess()
  chess.clear()
  for (const [sq, p] of Object.entries(board) as [import('chess.js').Square, PieceRef][]) chess.put({ type: p.type, color: p.color }, sq)
  const from = chess.attackers(kingSquare(board, loser) as import('chess.js').Square, other(loser)) as Square[]
  return last && from.includes(last) ? last : from[0]
}

/** The ending of a finished game, or undefined while it is still being played. */
export function sceneFor(log: readonly GameEvent[], live = false): Scene | undefined {
  const end = log[log.length - 1]
  if (end?.kind !== 'gameover') return undefined
  const board = end.boardAfter
  if (end.result === 'draw') {
    return { style: 'draw', board, king: kingSquare(board, 'w'), winner: 'w', title: end.reason === 'stalemate' ? 'Stalemate' : 'Draw', line: 'Both kings stand' }
  }
  const winner = end.result, loser = other(winner)
  const king = kingSquare(board, loser)
  const last = [...log].reverse().find((e) => e.kind === 'ply')
  const attacker = end.reason === 'checkmate' ? matingSquare(board, loser, last?.kind === 'ply' ? last.to : undefined) : undefined
  const style = attacker ? STYLE[board[attacker]!.type] : 'yield'
  const title = end.reason === 'resignation' ? `${colour(loser)} yields` : end.reason === 'time' ? `${colour(loser)} is out of time` : 'Checkmate'
  const scene: Scene = { style, board, king, attacker, winner, title, line: `${colour(winner)} wins` }
  if (live && attacker && last?.kind === 'ply') {
    const taken = last.captured
    scene.move = {
      from: last.from, to: last.to,
      ...(taken ? { taken: { type: taken.piece.type, color: taken.piece.color, square: taken.square } } : {}),
      ...(last.promotion ? { was: 'p' as const } : {}),
      ...(last.castle ? { rook: { from: last.castle.rookFrom, to: last.castle.rookTo } } : {}),
    }
  }
  return scene
}

/** Set positions for looking at each finish without playing a game to its end. */
export function previewScene(n: number): Scene {
  const P = (type: PieceType, color: Color) => ({ type, color }) as PieceRef
  const guard = { g8: P('k', 'b'), f7: P('p', 'b'), h7: P('p', 'b'), a7: P('p', 'b'), c6: P('n', 'b'), g1: P('k', 'w'), g2: P('p', 'w'), h2: P('p', 'w'), b2: P('p', 'w') }
  const without = (board: object, gone: string) => Object.fromEntries(Object.entries(board).filter(([sq]) => sq !== gone)) as BoardState
  const cases: [Style, Square, BoardState][] = [
    ['knight', 'h6', { ...guard, h6: P('n', 'w') } as BoardState],
    ['rook', 'a8', { ...guard, a8: P('r', 'w') } as BoardState],
    ['bishop', 'c4', without({ ...guard, c4: P('b', 'w') }, 'f7')],
    ['queen', 'g7', { ...guard, g7: P('q', 'w'), b2: P('b', 'w') } as BoardState],
    ['pawn', 'f7', { ...guard, f7: P('p', 'w') } as BoardState],
  ]
  const [style, attacker, board] = cases[((n % cases.length) + cases.length) % cases.length]!
  return { style, board, king: 'g8', attacker, winner: 'w', title: 'Checkmate', line: 'Preview' }
}

export interface Cue { t: number; kind: 'lift' | 'whoosh' | 'tap' | 'crack' | 'shatter' | 'thud' | 'clatter' }
export interface Timing {
  /** The camera has come down from overhead. */
  settled: number
  /** The attacker starts to move. */
  start: number
  /** The blow lands (all times are the world's, before slow motion). */
  hit: number
  end: number
}

const TRAVEL: Record<Style, number> = { pawn: 1500, knight: 950, bishop: 620, rook: 700, queen: 1000, yield: 0, draw: 0 }
export function timing(style: Style): Timing {
  const settled = 1300, start = 2000, hit = start + TRAVEL[style]
  return { settled, start, hit, end: style === 'draw' ? 2600 : style === 'yield' ? 4600 : hit + 2900 }
}

/** Slow motion for a moment after the blow: real time in, world time out. */
const SLOW = 620, RATE = 0.35
export function worldAt(style: Style, real: number) {
  const { hit } = timing(style)
  if (style === 'draw' || style === 'yield' || real <= hit) return real
  return real <= hit + SLOW ? hit + (real - hit) * RATE : hit + SLOW * RATE + (real - hit - SLOW)
}
export function realAt(style: Style, world: number) {
  const { hit } = timing(style)
  if (style === 'draw' || style === 'yield' || world <= hit) return world
  return world <= hit + SLOW * RATE ? hit + (world - hit) / RATE : hit + SLOW + (world - hit - SLOW * RATE)
}
export const duration = (style: Style) => realAt(style, timing(style).end)

export function cues(style: Style, moved = false): Cue[] {
  if (style === 'draw') return []
  const { start, hit } = timing(style)
  const at = (t: number, kind: Cue['kind']): Cue => ({ t: realAt(style, t), kind })
  if (style === 'yield') return [at(start + 620, 'thud'), at(start + 900, 'clatter')]
  if (moved) return [at(start - 210, 'tap'), ...cues(style).filter((c) => c.kind !== 'lift')] // the move is set down
  if (style === 'pawn') return [at(start + 300, 'tap'), at(start + 850, 'tap'), at(hit, 'tap'), at(hit + 900, 'crack'), at(hit + 1000, 'clatter')]
  return [
    at(start - 150, 'lift'), at(hit - Math.min(450, TRAVEL[style]), 'whoosh'),
    at(hit, style === 'queen' ? 'shatter' : 'crack'), at(hit + 380, 'thud'), at(hit + 520, 'clatter'),
  ]
}

/**
 * How far a standing piece has tipped, `s` seconds after a push of `push` radians a second: an
 * upside-down pendulum that rocks once as it lands. A pure function, so any moment can be drawn.
 */
export function tipped(s: number, push: number) {
  const REST = 1.5, DT = 1 / 240
  let angle = 0.02, speed = push, bounces = 0
  for (let t = 0; t < s; t += DT) {
    speed += 11 * Math.sin(angle) * DT
    angle += speed * DT
    if (angle >= REST) {
      angle = REST
      speed = bounces++ < 2 ? -speed * 0.22 : 0
      if (!speed) break
    }
  }
  return Math.min(angle, REST)
}

/** A thing thrown from height `y` at `up` squares a second: where it is after `s`, bouncing on the board. */
export function tossed(s: number, y: number, up: number, floor: number) {
  const G = 9
  let t = s, h = Math.max(y, floor), v = up, moved = 0
  for (let n = 0; n < 4; n++) {
    const lands = (v + Math.sqrt(v * v + 2 * G * (h - floor))) / G
    if (t < lands) return { y: h + v * t - 0.5 * G * t * t, airtime: moved + t, down: false }
    t -= lands; moved += lands
    v = (G * lands - v) * 0.3
    h = floor
    if (v < 0.5) break
  }
  return { y: floor, airtime: moved, down: true }
}
