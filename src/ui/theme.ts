// Appearance: light, dark or follow the system, plus the colours of the board itself. CSS reads the
// variables; the canvas boards (Pixi, the 3D ending) ask boardColors().
export type Mode = 'system' | 'light' | 'dark'
export const BOARDS = {
  wood: { label: 'Walnut', light: 0xcdb99a, dark: 0x7a5a44, frame: 0x3a1a1f },
  marble: { label: 'Marble', light: 0xd9d6cf, dark: 0x76777d, frame: 0x34353b },
  emerald: { label: 'Emerald', light: 0xd6d9b4, dark: 0x5c7f4e, frame: 0x26381f },
  ocean: { label: 'Ocean', light: 0xc3d3de, dark: 0x4d7090, frame: 0x1c3045 },
} as const
export type Board = keyof typeof BOARDS

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0')
let board: Board = 'wood'
export const boardColors = () => BOARDS[board]

export function applyTheme(mode: Mode, next: Board) {
  board = next in BOARDS ? next : 'wood'
  const dark = mode === 'dark' || (mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  const root = document.documentElement
  root.dataset.theme = dark ? 'dark' : 'light'
  const c = BOARDS[board]
  root.style.setProperty('--sq-light', hex(c.light))
  root.style.setProperty('--sq-dark', hex(c.dark))
  root.style.setProperty('--frame', hex(c.frame))
  // On Android the status and navigation bars are native: tell the app which way to colour them.
  ;(window as unknown as { bcBars?: { set(light: boolean): void } }).bcBars?.set(!dark)
  window.dispatchEvent(new Event('bc:theme'))
}
