// Character roster: pure, seed-derived data. Every client computes the identical roster from
// the shared seed, so nothing extra crosses the network. Visuals (2D/2.5D/3D) read this;
// they never invent it.
//
// DESIGN RULES (see notes in the project README / chat):
//  * Culture drives COSMETICS and naming, never how lethal or skilled a finisher is.
//  * Gender never gates or ranks finishers; weapon CLASS picks the kill-animation family.
//  * Both armies are mixed: no side is "a culture", and a culture is capped per side.
//  * Cultural/weapon entries below are a starting point and NEED review by people from
//    those cultures before any public release.
import type { Character, Color, Gender, PieceType, Roster, Weapon, WeaponClass } from './types'

/** >1 favours African cultures (11 of 22 cultures). 1.25 gives roughly 55% African per army. */
export const AFRICAN_WEIGHT = 1.25
/** Max characters of one culture on a single side, so armies stay mixed. */
export const MAX_PER_CULTURE_PER_SIDE = 3

interface Culture {
  id: string
  name: string
  region: 'africa' | 'other'
  names: Record<Gender, string[]>
  weapons: Weapon[]
}

const w = (id: string, cls: WeaponClass, real: string, scifi: string): Weapon => ({ id, class: cls, real, scifi })

export const CULTURES: Culture[] = [
  // ---- Africa ----
  { id: 'yoruba', name: 'Yoruba', region: 'africa',
    names: { f: ['Folake', 'Yetunde', 'Adebimpe', 'Funmilayo', 'Temitope'], m: ['Tunde', 'Olumide', 'Babatunde', 'Adewale', 'Kayode'] },
    weapons: [w('yo-ada', 'blade', 'Ada sword', 'Arc-ada'), w('yo-spear', 'polearm', 'Yoruba spear', 'Ion spear'), w('yo-bow', 'ranged', 'Hunter\'s bow', 'Rail-bow')] },
  { id: 'zulu', name: 'Zulu', region: 'africa',
    names: { f: ['Nomvula', 'Zodwa', 'Thandiwe', 'Nandi', 'Lindiwe'], m: ['Sipho', 'Themba', 'Bongani', 'Mandla', 'Dumisani'] },
    weapons: [w('zu-iklwa', 'polearm', 'Iklwa', 'Plasma iklwa'), w('zu-knob', 'blunt', 'Knobkerrie', 'Gravity knobkerrie'), w('zu-throw', 'ranged', 'Throwing spear', 'Homing javelin')] },
  { id: 'amhara', name: 'Ethiopian (Amhara)', region: 'africa',
    names: { f: ['Tsehay', 'Selam', 'Meskerem', 'Mulu', 'Almaz'], m: ['Bekele', 'Haile', 'Tadesse', 'Girma', 'Kebede'] },
    weapons: [w('am-shotel', 'blade', 'Shotel', 'Arc-shotel'), w('am-spear', 'polearm', 'Ethiopian spear', 'Pulse spear'), w('am-musket', 'ranged', 'Matchlock', 'Rail-musket')] },
  { id: 'akan', name: 'Akan (Ashanti)', region: 'africa',
    names: { f: ['Ama', 'Abena', 'Akosua', 'Adwoa', 'Yaa'], m: ['Kofi', 'Kwame', 'Kwabena', 'Yaw', 'Kwasi'] },
    weapons: [w('ak-sword', 'blade', 'Akan war sword', 'Plasma blade'), w('ak-gun', 'ranged', 'Dane gun', 'Rail Dane gun'), w('ak-spear', 'polearm', 'Akan spear', 'Ion spear')] },
  { id: 'hausa', name: 'Hausa', region: 'africa',
    names: { f: ['Hadiza', 'Ladi', 'Binta', 'Amina', 'Hauwa'], m: ['Musa', 'Garba', 'Danjuma', 'Audu', 'Sani'] },
    weapons: [w('ha-lance', 'polearm', 'Cavalry lance', 'Charge lance'), w('ha-sword', 'blade', 'Takobi sword', 'Arc-takobi'), w('ha-bow', 'ranged', 'Hausa bow', 'Rail-bow')] },
  { id: 'amazigh', name: 'Amazigh (Berber)', region: 'africa',
    names: { f: ['Dihya', 'Tiziri', 'Tilelli', 'Tanina', 'Tassadit'], m: ['Aksil', 'Amayas', 'Idir', 'Massin', 'Yugurten'] },
    weapons: [w('az-jav', 'ranged', 'Numidian javelins', 'Homing javelins'), w('az-flissa', 'blade', 'Flissa sword', 'Arc-flissa'), w('az-takouba', 'blade', 'Takouba', 'Plasma takouba')] },
  { id: 'somali', name: 'Somali', region: 'africa',
    names: { f: ['Hodan', 'Ayaan', 'Fadumo', 'Sagal', 'Ifrah'], m: ['Abdi', 'Mohamud', 'Farah', 'Hassan', 'Warsame'] },
    weapons: [w('so-bilaawe', 'blade', 'Bilaawe dagger', 'Mono-dagger'), w('so-spear', 'polearm', 'Somali spear', 'Pulse spear'), w('so-bow', 'ranged', 'Somali bow', 'Rail-bow')] },
  { id: 'kushite', name: 'Kushite (Nubian)', region: 'africa',
    names: { f: ['Amanitore', 'Amanirenas', 'Nawidemak', 'Khenensa', 'Shanakdakhete'], m: ['Taharqa', 'Piye', 'Shabaka', 'Aspelta', 'Tanutamun'] },
    weapons: [w('ku-bow', 'ranged', 'Composite bow', 'Rail-bow'), w('ku-sword', 'blade', 'Nubian sword', 'Arc-sword'), w('ku-mace', 'blunt', 'Kushite mace', 'Impact mace')] },
  { id: 'swahili', name: 'Swahili', region: 'africa',
    names: { f: ['Zuhura', 'Amani', 'Neema', 'Saida', 'Mwanaidi'], m: ['Juma', 'Baraka', 'Jabari', 'Rashidi', 'Hamisi'] },
    weapons: [w('sw-sime', 'blade', 'Sime', 'Arc-sime'), w('sw-spear', 'polearm', 'Swahili spear', 'Ion spear'), w('sw-musket', 'ranged', 'Matchlock', 'Rail-musket')] },
  { id: 'mandinka', name: 'Mandinka (Mali)', region: 'africa',
    names: { f: ['Fatoumata', 'Aminata', 'Kadiatou', 'Mariama', 'Awa'], m: ['Mamadou', 'Moussa', 'Seydou', 'Ibrahima', 'Modibo'] },
    weapons: [w('ma-bow', 'ranged', 'Mande bow', 'Rail-bow'), w('ma-spear', 'polearm', 'Mande spear', 'Pulse spear'), w('ma-club', 'blunt', 'War club', 'Impact club')] },
  { id: 'igbo', name: 'Igbo', region: 'africa',
    names: { f: ['Chioma', 'Ngozi', 'Adaeze', 'Nneka', 'Ifeoma'], m: ['Chidi', 'Emeka', 'Obinna', 'Ikenna', 'Chinedu'] },
    weapons: [w('ig-machete', 'blade', 'Machete', 'Mono-machete'), w('ig-spear', 'polearm', 'Igbo spear', 'Ion spear'), w('ig-club', 'blunt', 'War club', 'Impact club')] },
  // ---- Elsewhere ----
  { id: 'japanese', name: 'Japanese', region: 'other',
    names: { f: ['Sakura', 'Aiko', 'Haruka', 'Mei', 'Chiyo'], m: ['Kenji', 'Haruto', 'Daichi', 'Ryo', 'Takeshi'] },
    weapons: [w('jp-katana', 'blade', 'Katana', 'Plasma katana'), w('jp-naginata', 'polearm', 'Naginata', 'Arc-naginata'), w('jp-yumi', 'ranged', 'Yumi', 'Rail-yumi')] },
  { id: 'norse', name: 'Norse', region: 'other',
    names: { f: ['Astrid', 'Freydis', 'Sigrid', 'Ingrid', 'Gudrun'], m: ['Bjorn', 'Leif', 'Eirik', 'Ulf', 'Halvard'] },
    weapons: [w('no-axe', 'blade', 'Bearded axe', 'Thermal axe'), w('no-spear', 'polearm', 'Spear', 'Ion spear'), w('no-hammer', 'blunt', 'War hammer', 'Impact hammer')] },
  { id: 'mongol', name: 'Mongol', region: 'other',
    names: { f: ['Khulan', 'Oyun', 'Altan', 'Saruul', 'Borte'], m: ['Temur', 'Batu', 'Bold', 'Sukh', 'Ganzorig'] },
    weapons: [w('mo-bow', 'ranged', 'Composite bow', 'Rail-bow'), w('mo-sabre', 'blade', 'Sabre', 'Arc-sabre'), w('mo-mace', 'blunt', 'Mace', 'Impact mace')] },
  { id: 'rajput', name: 'Rajput (India)', region: 'other',
    names: { f: ['Meera', 'Lakshmi', 'Kavya', 'Ananya', 'Rani'], m: ['Arjun', 'Vikram', 'Rohan', 'Pratap', 'Karan'] },
    weapons: [w('ra-talwar', 'blade', 'Talwar', 'Arc-talwar'), w('ra-chakram', 'ranged', 'Chakram', 'Gravity chakram'), w('ra-gada', 'blunt', 'Gada mace', 'Impact gada')] },
  { id: 'maori', name: 'Maori', region: 'other',
    names: { f: ['Aroha', 'Mere', 'Hine', 'Kiri', 'Moana'], m: ['Tama', 'Rangi', 'Wiremu', 'Tane', 'Hemi'] },
    weapons: [w('mr-taiaha', 'polearm', 'Taiaha', 'Pulse taiaha'), w('mr-mere', 'blunt', 'Mere club', 'Impact mere'), w('mr-spear', 'ranged', 'Throwing spear', 'Homing javelin')] },
  { id: 'persian', name: 'Persian', region: 'other',
    names: { f: ['Shirin', 'Roxana', 'Parisa', 'Azadeh', 'Laleh'], m: ['Dariush', 'Kaveh', 'Babak', 'Arash', 'Farhad'] },
    weapons: [w('pe-shamshir', 'blade', 'Shamshir', 'Arc-shamshir'), w('pe-mace', 'blunt', 'Gorz mace', 'Impact gorz'), w('pe-bow', 'ranged', 'Recurve bow', 'Rail-bow')] },
  { id: 'mexica', name: 'Mexica (Aztec)', region: 'other',
    names: { f: ['Citlali', 'Xochitl', 'Itzel', 'Yaretzi', 'Quetzalli'], m: ['Cuauhtli', 'Tochtli', 'Ocelotl', 'Coyotl', 'Mazatl'] },
    weapons: [w('mx-macuahuitl', 'blade', 'Macuahuitl', 'Shard-macuahuitl'), w('mx-atlatl', 'ranged', 'Atlatl', 'Rail-atlatl'), w('mx-spear', 'polearm', 'Tepoztopilli', 'Ion spear')] },
  { id: 'quechua', name: 'Quechua (Andes)', region: 'other',
    names: { f: ['Killa', 'Sumaq', 'Nayra', 'Qori', 'Wayra'], m: ['Amaru', 'Yupanqui', 'Atoq', 'Kusi', 'Tupac'] },
    weapons: [w('qu-sling', 'ranged', 'Huaraca sling', 'Gravity sling'), w('qu-club', 'blunt', 'Star-headed club', 'Impact club'), w('qu-spear', 'polearm', 'Andean spear', 'Ion spear')] },
  { id: 'scots', name: 'Scottish Highlander', region: 'other',
    names: { f: ['Isla', 'Morag', 'Fiona', 'Mairi', 'Catriona'], m: ['Angus', 'Fergus', 'Hamish', 'Ruaridh', 'Calum'] },
    weapons: [w('sc-claymore', 'blade', 'Claymore', 'Plasma claymore'), w('sc-pike', 'polearm', 'Lochaber axe', 'Arc-halberd'), w('sc-bow', 'ranged', 'Longbow', 'Rail-bow')] },
  { id: 'filipino', name: 'Filipino', region: 'other',
    names: { f: ['Luningning', 'Dalisay', 'Mayumi', 'Tala', 'Liwayway'], m: ['Dakila', 'Bayani', 'Lakan', 'Magat', 'Tagumpay'] },
    weapons: [w('fi-kampilan', 'blade', 'Kampilan', 'Arc-kampilan'), w('fi-kali', 'blunt', 'Rattan stick', 'Impact baton'), w('fi-spear', 'polearm', 'Sibat spear', 'Ion spear')] },
  { id: 'korean', name: 'Korean', region: 'other',
    names: { f: ['Minji', 'Seoyeon', 'Yuna', 'Haeun', 'Jisoo'], m: ['Minjun', 'Joon', 'Hyun', 'Taesung', 'Seojun'] },
    weapons: [w('ko-hwando', 'blade', 'Hwando', 'Arc-hwando'), w('ko-bow', 'ranged', 'Gakgung bow', 'Rail-bow'), w('ko-spear', 'polearm', 'Gichang spear', 'Ion spear')] },
]

/** How much each piece type likes each weapon class (a culture only offers what it has). */
const AFFINITY: Record<PieceType, Record<WeaponClass, number>> = {
  p: { polearm: 3, blade: 2, blunt: 1, ranged: 1, unarmed: 0 },
  n: { polearm: 3, blade: 2, blunt: 1, ranged: 1, unarmed: 0 },
  b: { ranged: 3, blade: 1, polearm: 1, blunt: 1, unarmed: 0 },
  r: { blunt: 3, polearm: 2, blade: 1, ranged: 1, unarmed: 0 },
  q: { blade: 3, ranged: 1, polearm: 1, blunt: 1, unarmed: 0 },
  k: { blade: 2, blunt: 2, polearm: 1, ranged: 1, unarmed: 0 },
}

const BACK: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r']
const FILES = 'abcdefgh'

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function weighted<T>(items: T[], weight: (t: T) => number, r: () => number): T {
  const total = items.reduce((s, i) => s + weight(i), 0)
  let x = r() * total
  for (const i of items) { x -= weight(i); if (x <= 0) return i }
  return items[items.length - 1]!
}

export function generateRoster(seed: number): Roster {
  const r = rng(seed ^ 0x5eed5eed)
  const characters: Record<string, Character> = {}
  const bySquare: Roster['bySquare'] = {}
  // Pawns: opposite genders per side; the seed decides which side is which.
  const whiteF = r() < 0.5
  const pawnGender: Roster['pawnGender'] = { w: whiteF ? 'f' : 'm', b: whiteF ? 'm' : 'f' }

  for (const color of ['w', 'b'] as Color[]) {
    const perCulture = new Map<string, number>()
    const usedNames = new Set<string>()
    // Back rank: exactly 4 women and 4 men, shuffled by seed. Pawns follow pawnGender.
    const genders: Gender[] = ['f', 'f', 'f', 'f', 'm', 'm', 'm', 'm']
    for (let i = genders.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [genders[i], genders[j]] = [genders[j]!, genders[i]!] }

    const slots: { sq: string; type: PieceType; gender: Gender }[] = []
    const backRank = color === 'w' ? '1' : '8'
    const pawnRank = color === 'w' ? '2' : '7'
    for (let f = 0; f < 8; f++) {
      slots.push({ sq: FILES[f]! + backRank, type: BACK[f]!, gender: genders[f]! })
      slots.push({ sq: FILES[f]! + pawnRank, type: 'p', gender: pawnGender[color] })
    }

    for (const s of slots) {
      const open = CULTURES.filter((c) => (perCulture.get(c.id) ?? 0) < MAX_PER_CULTURE_PER_SIDE)
      const culture = weighted(open, (c) => (c.region === 'africa' ? AFRICAN_WEIGHT : 1), r)
      perCulture.set(culture.id, (perCulture.get(culture.id) ?? 0) + 1)
      const pool = culture.names[s.gender].filter((n) => !usedNames.has(color + n))
      const name = pool[Math.floor(r() * pool.length)] ?? culture.names[s.gender][0]!
      usedNames.add(color + name)
      const weapon = weighted(culture.weapons, (wp) => 0.2 + AFFINITY[s.type][wp.class], r)
      const id = `${color}-${s.sq}`
      characters[id] = {
        id, color, baseType: s.type, name, gender: s.gender,
        culture: culture.id, cultureName: culture.name, region: culture.region, weapon,
      }
      bySquare[s.sq] = id
    }
  }
  return { characters, bySquare, pawnGender }
}
