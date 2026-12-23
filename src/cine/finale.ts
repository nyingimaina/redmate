// Glue between the game and the 3D stage: builds the duel from game facts. Kept apart from stage.ts
// so main.ts can lazy-load the whole 3D chunk through this one module.
import type { Color, GameEvent, GameOverEvent, PieceRef, Roster } from '../core/types'
import { appearanceOf } from '../rig/appearance'
import { other, type Finisher, type Mode } from './duel'
import { FINISHERS, finisher as byId, MEMORY, pickFinisher } from './finishers'
import type { CineSpec } from './stage'
import { REGALS, type RegalId } from './outfits'
import type { Finish } from './agree'

export { playCinematic } from './stage'
export { loadHumans } from './human'

type Opts = Pick<CineSpec, 'gore' | 'volume'> & {
  /** Sides played at this screen. */
  local?: Color[]
  short?: boolean
  /** What the winner does afterwards. */
  celebrate?: 'surprise' | 'regal' | 'dance'
  movie?: boolean
  carved?: boolean
  /** Settled with the other device when the game began. */
  agreed?: Finish & { seed: number }
  board: CineSpec['board']
  orientation: Color
  stats?: CineSpec['stats']
}

const VALUE: Record<PieceRef['type'], number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const SEEN_KEY = 'bc:finishers'
const colour = (c: Color) => (c === 'w' ? 'White' : 'Black')

/** A random killing style, not one seen in the last many games. */
function nextFinisher(agreed?: string): Finisher {
  let seen: string[] = []
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[] } catch { /* start over */ }
  const id = agreed ?? pickFinisher(seen)
  localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, id].slice(-MEMORY)))
  return id
}

/** A ceremony (never the same one twice running), or none, in which case the winner dances. */
function nextRegal(celebrate: Opts['celebrate']): RegalId | undefined {
  if (celebrate === 'dance' || (celebrate !== 'regal' && Math.random() < 0.5)) return undefined
  const last = localStorage.getItem('bc:regal')
  const pool = REGALS.filter((r) => r !== last)
  const pick = pool[Math.floor(Math.random() * pool.length)]!
  localStorage.setItem('bc:regal', pick)
  return pick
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
    tap: mode !== 'draw' && !!o.local?.includes(winner),
    board: o.board, orientation: o.orientation, stats: o.stats, short: o.short, movie: o.movie, carved: o.carved,
    regal: mode === 'draw' ? undefined
      : o.agreed?.regal !== undefined ? (o.agreed.regal as RegalId | null) ?? undefined
      : nextRegal(o.celebrate),
    ...(o.agreed ? { seed: o.agreed.seed } : {}),
  }
}

/** How much of each army is still on the board. */
function remaining(board: readonly PieceRef[]): Record<Color, number> {
  const of = (c: Color) => board.reduce((n, p) => n + (p.color === c ? VALUE[p.type] : 0), 0) / 39
  return { w: Math.min(1, of('w')), b: Math.min(1, of('b')) }
}

/** The end-of-game duel, or undefined if the game is not over. */
export function specForGame(log: readonly GameEvent[], roster: Roster, o: Opts): CineSpec | undefined {
  const end = log[log.length - 1]
  if (end?.kind !== 'gameover') return undefined
  const { result, reason, boardAfter } = end as GameOverEvent
  const left = remaining(Object.values(boardAfter))
  if (result === 'draw') return { ...spec(roster, o, 'w', 'draw', 'behead', 0, reason === 'stalemate' ? 'Stalemate' : 'Draw', 'Neither king can finish it'), left }
  const winner: Color = result
  // A king who gave up is not fought, only dealt with.
  const mode: Mode = reason === 'resignation' ? 'execution' : 'duel'
  const finisher = nextFinisher(o.agreed?.finisher)
  if (o.agreed?.regal) localStorage.setItem('bc:regal', o.agreed.regal) // so it is not the next one either
  const how = reason === 'resignation' ? `${colour(other(winner))} yields` : reason === 'time' ? `${colour(other(winner))} runs out of time` : 'Checkmate'
  return { ...spec(roster, o, winner, mode, finisher, dominance(Object.values(boardAfter), winner), byId(finisher).title, how), left }
}

/** For judging the look without finishing a game: walks through every finisher, alternating winners. */
export function specForPreview(roster: Roster, o: Opts): CineSpec {
  const n = Number(localStorage.getItem('bc:preview')) || 0
  localStorage.setItem('bc:preview', String(n + 1))
  const winner: Color = n % 2 ? 'b' : 'w'
  const f = FINISHERS[n % FINISHERS.length]!
  return spec(roster, { ...o, local: [winner] }, winner, 'duel', f.id, Math.random(), f.title, 'Preview') // the preview waits for a tap too
}
