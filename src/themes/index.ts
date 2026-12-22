// The registry of styles. See README.md in this folder to add one.
import './editorial.css'
import './marigold.css'

export interface Style {
  label: string
  /** The board this style is designed around (used while the board setting is "Match style"). */
  board: { light: number; dark: number; frame: number }
}

export const STYLES = {
  marigold: { label: 'Marigold', board: { light: 0xf8e2b0, dark: 0x2f877d, frame: 0x2b1d4f } },
  editorial: { label: 'Editorial', board: { light: 0xcdb99a, dark: 0x7a5a44, frame: 0x3a1a1f } },
} satisfies Record<string, Style>
export type StyleId = keyof typeof STYLES
