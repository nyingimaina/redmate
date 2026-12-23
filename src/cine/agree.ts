// Settling, before the first move, how a game between two devices will end, so that checkmate,
// resignation or a fallen flag shows both players the same film. Pure data: the two may run
// different versions of the app with different catalogues.
import { FINISHERS, MEMORY } from './finishers'
import { REGALS, type RegalId } from './outfits'

export interface Catalogue { finishers: string[]; regals: string[] }
/** Either part may be missing when the two have nothing in common: each device then picks its own. */
export interface Finish { finisher?: string; /** null = the winner dances. */ regal?: string | null }
export type Celebrate = 'surprise' | 'regal' | 'dance'

export const catalogue = (): Catalogue => ({ finishers: FINISHERS.map((f) => f.id), regals: [...REGALS] })

const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string' && s.length < 40).slice(0, 500) : [])
export const readCatalogue = (x: any): Catalogue => ({ finishers: list(x?.finishers), regals: list(x?.regals) })

/** `recent`: finishers seen lately on this device, avoided while there are others to share. */
export function agree(theirs: Catalogue, celebrate: Celebrate, recent: readonly string[] = [], lastRegal = '', rnd: () => number = Math.random): Finish {
  const mine = catalogue()
  const one = <T>(pool: T[]) => pool[Math.floor(rnd() * pool.length)]
  const shared = mine.finishers.filter((f) => theirs.finishers.includes(f))
  const fresh = shared.filter((f) => !recent.slice(-MEMORY).includes(f))
  const finish: Finish = { finisher: one(fresh.length ? fresh : shared) }
  const regals = mine.regals.filter((r) => theirs.regals.includes(r))
  if (celebrate === 'dance' || (celebrate === 'surprise' && rnd() < 0.5)) finish.regal = null
  else if (regals.length) finish.regal = one(regals.filter((r) => r !== lastRegal)) ?? regals[0]
  return finish
}

/** Only what this device actually has is honoured. */
export function readFinish(x: any): Finish {
  const mine = catalogue()
  const out: Finish = {}
  if (mine.finishers.includes(x?.finisher)) out.finisher = x.finisher
  if (x?.regal === null) out.regal = null
  else if (mine.regals.includes(x?.regal)) out.regal = x.regal as RegalId
  return out
}
