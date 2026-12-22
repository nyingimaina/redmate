// A few numbers worth reading at a glance when the game ends. Pure.
import type { Color, GameEvent, PieceRef, PlyEvent } from './types'

const VALUE: Record<PieceRef['type'], number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

const NAMES: Record<PieceRef['type'], string> = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' }

export function gameStats(log: readonly GameEvent[], playedMs: number) {
  const plies = log.filter((e): e is PlyEvent => e.kind === 'ply')
  const end = log[log.length - 1]
  const winner = end?.kind === 'gameover' ? end.result : undefined
  const headline = end?.kind !== 'gameover' ? 'So far' : winner === 'draw' ? 'A draw' : `${winner === 'w' ? 'White' : 'Black'} wins by ${end.reason}`

  const captures = { w: 0, b: 0 }, taken = { w: 0, b: 0 }, kills = new Map<string, number>(), who = new Map<string, PieceRef['type']>()
  for (const p of plies) {
    if (!p.captured) continue
    captures[p.mover]++
    taken[p.mover] += VALUE[p.captured.piece.type]
    if (p.attackerId) { kills.set(p.attackerId, (kills.get(p.attackerId) ?? 0) + 1); who.set(p.attackerId, p.piece.type) }
  }
  const deadliest = (c: Color) => {
    const best = [...kills].filter(([id]) => id.startsWith(`${c}-`)).sort((a, b) => b[1] - a[1])[0]
    return best ? `${NAMES[who.get(best[0])!]} (${best[1]})` : 'No blood yet'
  }
  const minutes = Math.floor(playedMs / 60_000), seconds = Math.floor(playedMs / 1000) % 60
  const lead = taken.w - taken.b
  const rows: [string, string][] = [
    ['Moves', String(Math.ceil(plies.length / 2))],
    ['Time', `${minutes}:${String(seconds).padStart(2, '0')}`],
    ['Fallen', `White ${captures.b} · Black ${captures.w}`],
    ['Material', lead === 0 ? 'Even' : `${lead > 0 ? 'White' : 'Black'} +${Math.abs(lead)}`],
    ['White\u2019s deadliest', deadliest('w')],
    ['Black\u2019s deadliest', deadliest('b')],
  ]
  return { headline, rows }
}
export type GameStats = ReturnType<typeof gameStats>
