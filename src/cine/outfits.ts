// What a king (or those attending him) wears for each occasion. Data only.
export type Headgear = 'spiked' | 'arched' | 'mitre' | 'cap' | 'fur' | 'none'
export interface Outfit {
  robe: number
  trim: number
  /** How full the gown is, 1 = the war gown. */
  full: number
  cape?: number
  ermine?: boolean
  sash?: number
  head: Headgear
}

export type RegalId = 'canterbury' | 'mali' | 'mongol'
export const REGALS: RegalId[] = ['canterbury', 'mali', 'mongol']

const GOLD = 0xd9a93c
/** The winner keeps a clear White or Black mark on whatever they are dressed in. */
const army = (side: 'w' | 'b', ivory = 0xf1ead8, ebony = 0x15101a) => (side === 'w' ? ivory : ebony)

export function kingDress(id: RegalId, side: 'w' | 'b'): Outfit {
  if (id === 'mali') return { robe: 0x1f2f7a, trim: army(side), full: 1.45, sash: GOLD, head: 'cap' } // grand boubou
  if (id === 'mongol') return { robe: 0x15508a, trim: army(side), full: 1.25, sash: 0xe0a020, head: 'fur' } // deel
  return { robe: 0x8e0b20, trim: GOLD, full: 1.25, cape: army(side), ermine: true, head: 'arched' }
}

export const ARCHBISHOP: Outfit = { robe: 0xf2ecdc, trim: GOLD, full: 1.15, cape: 0xb58a2c, head: 'mitre' }
export const GRIOT: Outfit = { robe: 0xb8641c, trim: 0xf1ead8, full: 1.35, head: 'cap' }
export const NOBLE: Outfit = { robe: 0x6b3f22, trim: GOLD, full: 1.22, sash: 0x8e0b20, head: 'fur' }
