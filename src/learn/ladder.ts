// Puts hints in front of the review's "Show answer", without the review having to know.
import { hint } from './hints'

export function attachHintLadder(root: HTMLElement, lookup: (ply: number) => { fen: string; good: string } | undefined): () => void {
  const taken = new Map<string, number>() // hints already had, per position
  const current = () => {
    const ply = root.querySelector('.review:not(.practice) [data-ply].on')?.getAttribute('data-ply')
    return ply ? lookup(Number(ply)) : undefined
  }
  const answers = () => Array.from(root.querySelectorAll<HTMLButtonElement>('.review:not(.practice) .review-detail button'))

  const relabel = () => {
    const at = current()
    for (const b of answers()) {
      if (b.textContent !== 'Show answer' || !at || (taken.get(at.fen) ?? 0) >= 2) continue
      b.textContent = 'Hint'
      b.dataset.hint = 'yes'
    }
  }
  const watcher = new MutationObserver(relabel)
  watcher.observe(root, { childList: true, subtree: true })

  // Capture: runs before the button's own handler, which only gets the tap once the hints are used up.
  const intercept = (e: Event) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-hint]')
    const at = b && current()
    if (!b || !at) return
    e.stopPropagation()
    const level = (taken.get(at.fen) ?? 0) + 1
    taken.set(at.fen, level)
    const p = document.createElement('p')
    p.textContent = hint(at.fen, at.good, level as 1 | 2)
    b.parentElement!.appendChild(p)
    if (level >= 2) {
      b.textContent = 'Show answer'
      delete b.dataset.hint
    }
  }
  root.addEventListener('click', intercept, true)
  return () => {
    watcher.disconnect()
    root.removeEventListener('click', intercept, true)
  }
}
