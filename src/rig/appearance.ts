// Character -> Appearance. Deterministic, pure, renderer-agnostic.
// NOTE: skin tone / hair are deliberately drawn from the character id, NOT mapped from culture.
// Mapping culture to a look is a sensitive art-direction decision that needs input from people of
// those cultures; this keeps the prototype from baking stereotypes into code.
import type { Character, Color, PieceType, WeaponClass } from '../core/types'
import type { Appearance, HairStyle } from './types'

export function hash32(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  h ^= h >>> 15
  h = Math.imul(h, 2246822519)
  h ^= h >>> 13
  return h >>> 0
}

export function hsl(h: number, s: number, l: number) {
  s /= 100; l /= 100
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const kk = (n + h / 30) % 12
    return Math.round(255 * (l - a * Math.max(-1, Math.min(kk - 3, 9 - kk, 1))))
  }
  return (f(0) << 16) | (f(8) << 8) | f(4)
}

export const shade = (c: number, f: number) => {
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((c >> s) & 255) * f)))
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}
export const mix = (a: number, b: number, t: number) => {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t)
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

// Two unmistakable uniforms. The SIDE is the loudest thing about a character; culture only tints a small accent.
export const TEAM = {
  w: { outfit: 0xf4ecd8, cape: 0xe9dcc0, trim: 0xd9a21b, metal: 0xe6e9ee },
  b: { outfit: 0x2a2126, cape: 0x14090c, trim: 0xc8102e, metal: 0x4a4f5a },
} as const

// Darkest tone is a real brown, not near-black: features must stay readable at small size on every tone.
export const SKIN = [0x6e4430, 0x835238, 0x9a6442, 0xb27850, 0xc68e64, 0xdaa882, 0xe9c4a0, 0xf3d9bd]
const HAIR = [0x0f0a08, 0x1c120d, 0x2e1c12, 0x4a2c1a, 0x7a4a24, 0xa8742f, 0xb8b8b8]
const HAIR_F: HairStyle[] = ['long', 'bun', 'locs', 'afro', 'braids', 'short']
const HAIR_M: HairStyle[] = ['short', 'shaved', 'afro', 'locs', 'braids', 'short']
const SCALE: Record<PieceType, number> = { p: 0.84, n: 0.98, b: 1.0, r: 1.0, q: 1.08, k: 1.16 }
// Fallback weapon class for a piece with no roster (e.g. tests): pick something that suits its type.
const DEFAULT_WEAPON: Record<PieceType, WeaponClass> = { p: 'polearm', n: 'polearm', b: 'unarmed', r: 'blunt', q: 'blade', k: 'blade' }

export function appearanceOf(ch: Character | undefined, type: PieceType, color: Color): Appearance {
  const key = ch?.id ?? `${color}-${type}`
  const h = hash32(key)
  const gender = ch?.gender ?? (h & 1 ? 'f' : 'm')
  const styles = gender === 'f' ? HAIR_F : HAIR_M
  // The side must stay readable: white outfits are light, black outfits are dark; hue comes from culture.
  const hue = hash32(ch?.culture ?? key) % 360
  const team = TEAM[color]
  return {
    characterId: ch?.id,
    side: color,
    pieceType: type,
    weapon: ch?.weapon.class ?? DEFAULT_WEAPON[type],
    gender,
    skin: SKIN[(h >>> 3) % SKIN.length]!,
    hair: HAIR[(h >>> 7) % HAIR.length]!,
    hairStyle: styles[(h >>> 11) % styles.length]!,
    outfit: team.outfit,
    trim: team.trim,
    accent: hsl(hue, 55, color === 'w' ? 48 : 52),
    scale: SCALE[type],
  }
}
