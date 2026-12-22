// Finisher content as DATA. The attacker's WEAPON CLASS picks the attack family; the victim's
// piece type picks the death. Culture and gender never change lethality (they only change
// names/looks). Presenters map the ids to visuals.
import type { Character, Color, PieceType, WeaponClass } from './types'

export interface Variant {
  id: string
  verb: string
}

export const ATTACK_BY_CLASS: Record<WeaponClass, Variant[]> = {
  blade: [{ id: 'slash', verb: 'SLICES' }, { id: 'sever', verb: 'DECAPITATES' }, { id: 'cleave', verb: 'CLEAVES' }],
  blunt: [{ id: 'crush', verb: 'CRUSHES' }, { id: 'smash', verb: 'SMASHES' }, { id: 'rubble', verb: 'BURIES' }],
  polearm: [{ id: 'lance', verb: 'SKEWERS' }, { id: 'pitchfork', verb: 'IMPALES' }, { id: 'stab', verb: 'RUNS THROUGH' }],
  ranged: [{ id: 'shoot', verb: 'SHOOTS' }, { id: 'pin', verb: 'PINS' }, { id: 'smite', verb: 'PIERCES' }],
  unarmed: [{ id: 'throttle', verb: 'STRANGLES' }, { id: 'trample', verb: 'TRAMPLES' }, { id: 'hex', verb: 'HEXES' }],
}

export const DEATH: Record<PieceType, Variant[]> = {
  p: [{ id: 'splat', verb: 'splattered' }, { id: 'burst', verb: 'burst in half' }],
  n: [{ id: 'unhorse', verb: 'unhorsed' }, { id: 'ragdoll', verb: 'ragdolled' }],
  b: [{ id: 'dissolve', verb: 'dissolved' }, { id: 'unfrock', verb: 'sent to the heavens' }],
  r: [{ id: 'crumble', verb: 'crumbled' }, { id: 'collapse', verb: 'brought down' }],
  q: [{ id: 'scream', verb: 'silenced' }, { id: 'shatter', verb: 'shattered' }],
  k: [{ id: 'dethrone', verb: 'dethroned' }, { id: 'topple', verb: 'toppled' }],
}

export const OVERRIDES: Record<string, string> = {
  'p>q': 'THE UPSET',
  'q>k': 'ROYAL EXECUTION',
  'k>q': 'REGICIDE REVERSED',
  'n>b': 'HOLY RIDE',
  'r>r': 'TITAN CLASH',
}

export function pieceName(t: PieceType): string {
  return { p: 'PAWN', n: 'KNIGHT', b: 'BISHOP', r: 'ROOK', q: 'QUEEN', k: 'KING' }[t]
}

/** finisherId format: "<attackVariantIdx>.<deathVariantIdx>" (index into the class / victim lists). */
export function parseFinisher(id: string, cls: WeaponClass, victim: PieceType) {
  const parts = id.split('.')
  if (parts.length !== 2) return null
  const a = Number(parts[0])
  const d = Number(parts[1])
  const atk = Number.isInteger(a) ? ATTACK_BY_CLASS[cls][a] : undefined
  const dth = Number.isInteger(d) ? DEATH[victim][d] : undefined
  return atk && dth ? { attack: atk, death: dth } : null
}

export function isValidFinisher(id: unknown, cls: WeaponClass, victim: PieceType): id is string {
  return typeof id === 'string' && parseFinisher(id, cls, victim) !== null
}

/** Deterministic pick from (gameSeed, ply) so every client agrees without extra messages. */
export function pickFinisher(seed: number, ply: number, cls: WeaponClass, victim: PieceType): string {
  let h = (seed ^ Math.imul(ply, 0x9e3779b1)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  const a = h % ATTACK_BY_CLASS[cls].length
  const d = (h >>> 8) % DEATH[victim].length
  return `${a}.${d}`
}

export interface FinisherInfo {
  title: string
  line: string
  attackId: string
  deathId: string
}

export function describeFinisher(opts: {
  id: string
  attackerType: PieceType
  victimType: PieceType
  /** The side striking. */
  color: Color
  /** Only for the weapon: captions name pieces, never people. */
  attacker?: Character
  /** Which weapon names to show. Purely a presentation choice; not synced. */
  pack?: 'real' | 'scifi'
}): FinisherInfo {
  const { id, attackerType, victimType, color, attacker, pack = 'real' } = opts
  const cls = attacker?.weapon.class ?? 'unarmed'
  const parsed = parseFinisher(id, cls, victimType)
  if (!parsed) return { title: 'FINISHER', line: '', attackId: '', deathId: '' }
  const [ours, theirs] = color === 'w' ? ['WHITE', 'BLACK'] : ['BLACK', 'WHITE']
  const aName = `${ours} ${pieceName(attackerType)}`
  const vName = `${theirs} ${pieceName(victimType)}`
  const special = OVERRIDES[`${attackerType}>${victimType}`]
  const sentence = `${aName} ${parsed.attack.verb} ${vName}`
  const title = special ?? sentence
  const weapon = attacker ? (pack === 'scifi' ? attacker.weapon.scifi : attacker.weapon.real) : ''
  // Special-capture titles replace the sentence, so the names move to the subline.
  const line = [special ? sentence : '', weapon, `${pieceName(victimType)} ${parsed.death.verb}`].filter(Boolean).join(' · ')
  return { title, line, attackId: parsed.attack.id, deathId: parsed.death.id }
}
