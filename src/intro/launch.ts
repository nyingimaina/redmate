// The studio opening: whether to show it, and a cover that goes up at once so the board never
// flashes first. The scene itself (and Three.js) is only fetched when it is going to play.
const KEY = 'bc:intro'
export const introWanted = () => localStorage.getItem(KEY) !== 'off'
export const setIntroWanted = (on: boolean) => localStorage.setItem(KEY, on ? 'on' : 'off')

/** Resolves when the opening has finished or been skipped. Never rejects: the game must start. */
export async function showIntro(sound: boolean): Promise<void> {
  if (document.querySelector('.intro')) return
  const root = document.createElement('div')
  root.className = 'intro'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', 'Opening titles')
  document.body.appendChild(root)
  const skip = new AbortController()
  const actions = document.createElement('div')
  actions.className = 'intro-actions'
  const button = (label: string, act: () => void) => {
    const b = document.createElement('button')
    b.type = 'button'; b.textContent = label
    b.onclick = () => { act(); skip.abort() }
    actions.appendChild(b)
    return b
  }
  button('Don\u2019t show again', () => setIntroWanted(false))
  const first = button('Skip', () => {})
  root.appendChild(actions)
  first.focus()
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') skip.abort() }
  window.addEventListener('keydown', key)
  const w = window as unknown as { __back?: () => boolean }
  const back = w.__back
  w.__back = () => { skip.abort(); return true } // Android's Back button skips
  try {
    // The titles are set in their own faces: have them ready before the first card shows.
    const faces = ["700 40px Cinzel", "600 20px Cinzel", "700 80px 'Cinzel Decorative'"].map((f) => document.fonts.load(f))
    const [{ playIntro }] = await Promise.all([import('./scene'), Promise.race([Promise.allSettled(faces), new Promise((r) => setTimeout(r, 1500))])])
    if (!skip.signal.aborted) await playIntro(root, skip.signal, sound)
  } catch (e) {
    console.warn('opening titles unavailable', e)
  } finally {
    window.removeEventListener('keydown', key)
    w.__back = back
    root.classList.add('out')
    setTimeout(() => root.remove(), 500)
  }
}
