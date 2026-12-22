// Covers the gap between the last move and the duel: a blood-red wipe into a title card. Only
// transform and opacity are animated, so it keeps moving while the 3D scene is busy building.
import { tone, type Recipe } from '../audio/engine'
import type { GameStats } from '../core/stats'

/** Two war drums and a low swell. */
export const curtainSound: Recipe = (c) => {
  for (const [at, gain] of [[0, 1], [0.42, 0.75], [0.62, 0.9]] as const) tone(c, { f0: 110, f1: 38, at, dur: 0.45, gain })
  tone(c, { type: 'sawtooth', f0: 55, f1: 82, at: 0.1, dur: 1.6, gain: 0.12, a: 0.5 })
}

const READING_MS = 3500 // long enough for the numbers; a tap moves on

/** Raise the card at once; the returned function lifts it (never before it can be read, unless tapped). */
export function raiseCurtain(white: string, black: string, stats: GameStats) {
  const root = document.createElement('div')
  root.className = 'curtain'
  root.setAttribute('role', 'status')
  root.innerHTML = '<i class="wipe"></i><div class="card"><span class="white"></span><b>VS</b><span class="black"></span><h2></h2><dl></dl><small>The kings meet</small><em></em></div>'
  root.querySelector('.white')!.textContent = white
  root.querySelector('.black')!.textContent = black
  root.querySelector('h2')!.textContent = stats.headline
  stats.rows.forEach(([label, value], i) => {
    const row = document.createElement('div')
    row.style.animationDelay = `${0.8 + i * 0.18}s`
    row.append(Object.assign(document.createElement('dt'), { textContent: label }), Object.assign(document.createElement('dd'), { textContent: value }))
    root.querySelector('dl')!.append(row)
  })
  document.body.appendChild(root)
  const since = performance.now()
  let lifting: Promise<void> | undefined
  let hurry = () => {}
  let tapped = false
  root.addEventListener('click', () => { tapped = true; hurry() })
  return () => (lifting ??= new Promise<void>((done) => {
    const go = () => {
      hurry = () => {}
      root.classList.add('out')
      setTimeout(() => { root.remove(); done() }, 350)
    }
    const timer = setTimeout(go, tapped ? 0 : Math.max(0, READING_MS - (performance.now() - since)))
    hurry = () => { clearTimeout(timer); go() }
  }))
}
