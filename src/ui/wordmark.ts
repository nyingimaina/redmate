// The name, set with blood on it: run-off from the feet of some letters and a scatter of flecks.
// Each letter gets a slot of fixed width, so the drips stay on their strokes whatever serif the
// device has. With gore off the styles hide the blood and leave a clean wordmark.
import { GAME_NAME } from '../config'

const SLOT = 92, WIDE = 80, BASE = 100
/** A run of blood: letter, how far across its slot, width, length. */
const DRIPS: [number, number, number, number][] = [
  [0, 0.08, 9, 34], [1, 0.1, 7, 16], [2, 0.14, 10, 52], [2, 0.62, 5, 14], [3, 0.04, 6, 22],
  [4, 0.86, 9, 40], [5, 0.48, 11, 62], [6, 0.1, 6, 20], [6, 0.84, 8, 30],
]
/** A fleck: x, y, radius. */
const FLECKS: [number, number, number][] = [
  [8, 16, 3.5], [17, 6, 1.6], [2, 30, 1.8], [204, 8, 2.2], [214, 17, 4.5], [224, 9, 1.4], [372, 118, 2.6],
  [430, 4, 1.5], [538, 14, 5], [552, 4, 2], [560, 24, 1.3], [634, 44, 2.8], [642, 58, 1.5], [96, 132, 2], [470, 140, 2.4],
]

let made = 0
export function wordmark(): string {
  const id = `wm${made++}`
  const letters = [...GAME_NAME.toUpperCase()]
  const width = SLOT * letters.length
  const x = (i: number, at: number) => SLOT * i + (SLOT - WIDE) / 2 + WIDE * at
  // Each run narrows from the letter and swells into a bead at the bottom.
  const drip = ([i, at, w, len]: (typeof DRIPS)[number], n: number) => {
    const cx = x(i, at) + w / 2, top = BASE - 6, end = BASE + len, r = w * 0.55
    return `<path class="run" style="animation-delay:${(n * 0.17).toFixed(2)}s" d="M${cx - w} ${top}C${cx - w / 4} ${top + 3} ${cx - w / 3} ${top + 9} ${cx - w / 3.2} ${end - r * 1.6}C${cx - r * 1.35} ${end + r * 0.9} ${cx + r * 1.35} ${end + r * 0.9} ${cx + w / 3.2} ${end - r * 1.6}C${cx + w / 3} ${top + 9} ${cx + w / 4} ${top + 3} ${cx + w} ${top}Z"/>`
  }
  return `<svg class="wordmark" viewBox="0 0 ${width} 172" role="img" aria-label="${GAME_NAME}">
<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="14" x2="0" y2="150"><stop offset="0" stop-color="#ff5148"/><stop offset=".5" stop-color="#d0101c"/><stop offset="1" stop-color="#7c0610"/></linearGradient></defs>
<g class="letters" fill="url(#${id})">${letters.map((c, i) => `<text x="${x(i, 0)}" y="${BASE}" textLength="${WIDE}" lengthAdjust="spacingAndGlyphs">${c}</text>`).join('')}</g>
<g class="blood" fill="url(#${id})">${DRIPS.filter(([i]) => i < letters.length).map(drip).join('')}${FLECKS.map(([fx, fy, r]) => `<circle cx="${fx}" cy="${fy}" r="${r}"/>`).join('')}<circle class="fall" cx="${x(5, 0.48) + 5.5}" cy="${BASE + 68}" r="4"/></g>
</svg>`
}
