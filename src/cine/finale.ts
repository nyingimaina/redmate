// Glue between the game and the 3D stage: builds the duel from game facts. Kept apart from stage.ts
// so main.ts can lazy-load the whole 3D chunk through this one module.
import type { Color, GameEvent, GameOverEvent, PieceRef, Roster } from '../core/types'
import { appearanceOf } from '../rig/appearance'
import { FINISHERS, other, type Finisher, type Mode } from './duel'
import type { CineSpec } from './stage'

export { playCinematic } from './stage'
export { loadHumans } from './human'

type Opts = Pick<CineSpec, 'gore' | 'volume'>

const VALUE: Record<PieceRef['type'], number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const LAST_KEY = 'bc:finisher'
const colour = (c: Color) => (c === 'w' ? 'White' : 'Black')

/** A random killing style, never the one seen last time. */
function nextFinisher(): Finisher {
  const last = localStorage.getItem(LAST_KEY)
  const pool = FINISHERS.filter((f) => f.id !== last)
  const id = pool[Math.floor(Math.random() * pool.length)]!.id
  localStorage.setItem(LAST_KEY, id)
  return id
}

/** How far ahead the winner was on material, 0..1: a runaway game makes a one-sided duel. */
function dominance(board: readonly PieceRef[], winner: Color) {
  const of = (c: Color) => board.reduce((n, p) => n + (p.color === c ? VALUE[p.type] : 0), 0)
  return Math.max(0, Math.min(1, (of(winner) - of(other(winner))) / 12))
}

function spec(roster: Roster, o: Opts, winner: Color, mode: Mode, finisher: Finisher, lead: number, title: string, line: string): CineSpec {
  const king = (c: Color) => roster.characters[c === 'w' ? 'w-e1' : 'b-e8']
  return {
    winner, mode, finisher, dominance: lead, seed: (Math.random() * 2 ** 32) >>> 0,
    white: appearanceOf(king('w'), 'k', 'w'), black: appearanceOf(king('b'), 'k', 'b'),
    names: { w: king('w')?.name ?? 'The king', b: king('b')?.name ?? 'The king' },
    title, line, gore: o.gore, volume: o.volume,
  }
}

/** The end-of-game duel, or undefined if the game is not over. */
export function specForGame(log: readonly GameEvent[], roster: Roster, o: Opts): CineSpec | undefined {
  const end = log[log.length - 1]
  if (end?.kind !== 'gameover') return undefined
  const { result, reason, boardAfter } = end as GameOverEvent
  const names = (c: Color) => roster.characters[c === 'w' ? 'w-e1' : 'b-e8']?.name ?? colour(c)
  if (result === 'draw') return spec(roster, o, 'w', 'draw', 'behead', 0, reason === 'stalemate' ? 'Stalemate' : 'Draw', 'Neither king can finish it')
  const winner: Color = result
  // A king who gave up is not fought, only dealt with.
  const mode: Mode = reason === 'resignation' ? 'execution' : 'duel'
  const picked = nextFinisher()
  const finisher = mode === 'execution' && picked !== 'behead' && picked !== 'execute' ? 'execute' : picked
  const how = reason === 'resignation' ? `${names(other(winner))} yields` : reason === 'time' ? `${names(other(winner))} runs out of time` : 'Checkmate'
  return spec(roster, o, winner, mode, finisher, dominance(Object.values(boardAfter), winner), FINISHERS.find((f) => f.id === finisher)!.title, `${how} · ${colour(winner)} wins`)
}

let previews = 0
/** For judging the look without finishing a game: walks through every finisher, alternating winners. */
export function specForPreview(roster: Roster, o: Opts): CineSpec {
  const n = previews++
  const winner: Color = n % 2 ? 'b' : 'w'
  const f = FINISHERS[n % FINISHERS.length]!
  return spec(roster, o, winner, 'duel', f.id, Math.random(), f.title, `${colour(winner)} wins`)
}
