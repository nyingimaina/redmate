// Calls a player back to the board: sound, a flashing tab title and a vibration when the other side
// moves, and one reminder if nothing happens for a while.
import type { Sfx } from '../audio/engine'
import { yourTurn } from '../audio/alerts'
import { buzz } from './haptics'

const REMIND_MS = 30_000

export function attention(sfx: Sfx, title: string, enabled: () => boolean) {
  let reminder: ReturnType<typeof setTimeout> | undefined
  let flash: ReturnType<typeof setInterval> | undefined
  const calm = () => {
    clearTimeout(reminder)
    clearInterval(flash)
    flash = undefined
    document.title = title
  }
  // Coming back to the tab is enough to stop the flashing; the reminder waits for an actual move.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { clearInterval(flash); flash = undefined; document.title = title }
  })
  return {
    /** It is now your turn. \`threat\` 0..1: how much danger you are in. */
    call(threat = 0) {
      calm()
      if (!enabled()) return
      sfx.run(yourTurn(threat))
      buzz(threat >= 0.7 ? 'blunt' : 'step')
      if (document.hidden) {
        let on = false
        flash = setInterval(() => { on = !on; document.title = on ? '\u25cf Your move' : title }, 900)
        document.title = '\u25cf Your move'
      }
      reminder = setTimeout(() => { if (enabled()) { sfx.run(yourTurn(threat)); buzz('step') } }, REMIND_MS)
    },
    /** You moved, or the game ended. */
    calm,
  }
}
