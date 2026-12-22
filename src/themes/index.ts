// The registry of styles. See README.md in this folder to add one.
import './cutpaper.css'
import './editorial.css'
import './instrument.css'
import './marigold.css'
import './onebit.css'
import './transit.css'

export interface Style {
  label: string
  /** The board this style is designed around (used while the board setting is "Match style"). */
  board: { light: number; dark: number; frame: number }
}

export const STYLES = {
  marigold: { label: 'Marigold', board: { light: 0xf8e2b0, dark: 0x2f877d, frame: 0x2b1d4f } },
  editorial: { label: 'Editorial', board: { light: 0xcdb99a, dark: 0x7a5a44, frame: 0x3a1a1f } },
  instrument: { label: 'Instrument', board: { light: 0xdcd8cd, dark: 0x8a867b, frame: 0x2a2b28 } },
  transit: { label: 'Transit', board: { light: 0xf0efea, dark: 0x6d6e71, frame: 0x000000 } },
  onebit: { label: 'One-Bit', board: { light: 0xfbfbf6, dark: 0x808080, frame: 0x0c0c0c } },
  cutpaper: { label: 'Cut Paper', board: { light: 0xefe4c9, dark: 0xb9471f, frame: 0x14110f } },
} satisfies Record<string, Style>
export type StyleId = keyof typeof STYLES
