// Ratings worked out on this device from whatever records it holds. Same records, same table.
import { NEW_RATING, games, rate, type Rating } from '../core/rating'
import { verify, type GameRecord, type Verdict } from './record'

export const PAIR_PER_DAY = 3

export interface Standing {
  id: string
  name: string
  /** Joined to you through games actually played; invented players are not. */
  linked: boolean
  rating: Rating
  opponents: number
  provisional: boolean
  unfinished: number
  /** Game numbers we hold no record of: possibly hidden, possibly just not seen yet. */
  missing: number
  /** Signed two different games under one number, which an honest app never does. */
  doubled: boolean
}

const checked = new Map<string, Promise<Verdict>>()
/** Signatures are slow to check, so each distinct record is checked once. */
function judge(r: GameRecord) {
  const key = JSON.stringify(r)
  let v = checked.get(key)
  if (!v) checked.set(key, (v = verify(r)))
  return v
}

export async function table(records: GameRecord[], me?: string): Promise<Standing[]> {
  const found = new Map<string, Verdict>()
  for (const r of records) {
    try {
      const v = await judge(r)
      if (found.get(v.id)?.score === undefined) found.set(v.id, v) // a finished copy beats an unfinished one
    } catch { /* forged or damaged: it proves nothing */ }
  }
  const all = [...found.values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
  const names = new Map<string, string>()
  const seen = new Map<string, { rating: Rating; opponents: Set<string>; numbers: Map<number, string>; unfinished: number; doubled: boolean }>()
  const of = (id: string) => {
    let p = seen.get(id)
    if (!p) seen.set(id, (p = { rating: NEW_RATING, opponents: new Set(), numbers: new Map(), unfinished: 0, doubled: false }))
    return p
  }
  const today = new Map<string, number>()
  for (const v of all) {
    const w = of(v.white.id), b = of(v.black.id)
    for (const [p, seat] of [[w, v.white], [b, v.black]] as const) {
      if (p.numbers.has(seat.number)) p.doubled = true
      p.numbers.set(seat.number, v.id)
      if (seat.name) names.set(seat.id, seat.name)
    }
    if (v.score === undefined) { if (v.plies >= 4) { w.unfinished++; b.unfinished++ } continue }
    const pair = [v.white.id, v.black.id].sort().join() + Math.floor(v.at / 86_400_000)
    today.set(pair, (today.get(pair) ?? 0) + 1)
    if (today.get(pair)! > PAIR_PER_DAY) continue
    const before = [w.rating.value, b.rating.value] as const
    w.rating = rate(w.rating, before[1], v.score)
    b.rating = rate(b.rating, before[0], (1 - v.score) as 0 | 0.5 | 1)
    w.opponents.add(v.black.id)
    b.opponents.add(v.white.id)
  }
  const linked = new Set(me ? [me] : [])
  for (const id of linked) for (const other of seen.get(id)?.opponents ?? []) linked.add(other) // a set grows as we walk it
  return [...seen].map(([id, p]) => ({
    id, name: names.get(id) ?? 'Unnamed', linked: linked.has(id), rating: p.rating, opponents: p.opponents.size, unfinished: p.unfinished, doubled: p.doubled,
    missing: [...p.numbers.keys()].reduce((a, n) => Math.max(a, n), 0) - p.numbers.size,
    provisional: games(p.rating) < 10 || p.opponents.size < 4,
  })).sort((a, b) => +b.linked - +a.linked || +a.provisional - +b.provisional || +a.doubled - +b.doubled || b.rating.value - a.rating.value)
}
