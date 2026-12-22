// Shared promotion picker: a small modal overlay, used by every presenter (DOM, Pixi, future ones).
// It is pure DOM so a 3D presenter can reuse it too. Resolves with the chosen piece, or null if cancelled.
import type { Color, PieceType } from '../core/types'

const GLYPH: Record<string, string> = { q: '♛', r: '♜', b: '♝', n: '♞' }
const LABEL: Record<string, string> = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }
const ORDER = ['q', 'r', 'b', 'n']

export function askPromotion(color: Color, options: PieceType[]): Promise<PieceType | null> {
  const choices = ORDER.filter((t) => options.includes(t as PieceType)) as PieceType[]
  return new Promise((resolve) => {
    const back = document.createElement('div')
    back.className = 'bc-promo-back'
    const box = document.createElement('div')
    box.className = 'bc-promo'
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-label', 'Choose promotion piece')
    const title = document.createElement('div')
    title.className = 'bc-promo-title'
    title.textContent = 'Promote to'
    const row = document.createElement('div')
    row.className = 'bc-promo-row'
    const done = (v: PieceType | null) => {
      window.removeEventListener('keydown', onKey, true)
      back.remove()
      resolve(v)
    }
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase()
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null) }
      else if (choices.includes(k as PieceType)) { e.preventDefault(); e.stopPropagation(); done(k as PieceType) }
    }
    for (const t of choices) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = `bc-promo-btn ${color === 'w' ? 'w' : 'b'}`
      b.dataset.piece = t
      b.innerHTML = `<span class="g">${GLYPH[t]}\uFE0E</span><span class="n">${LABEL[t]}</span>`
      b.addEventListener('click', () => done(t))
      row.appendChild(b)
    }
    box.append(Object.assign(document.createElement('div'), { className: 'sheet-grip' }), title, row)
    back.appendChild(box)
    back.addEventListener('pointerdown', (e) => { if (e.target === back) done(null) })
    window.addEventListener('keydown', onKey, true)
    document.body.appendChild(back)
    ;(row.firstElementChild as HTMLElement | null)?.focus()
  })
}

/** Auto-queen when there is nothing to choose; otherwise ask. null = cancelled. */
export async function choosePromotion<T extends { promotion?: PieceType }>(color: Color, options: T[]): Promise<T | null> {
  if (options.length === 1) return options[0]!
  const piece = await askPromotion(color, options.map((m) => m.promotion).filter((p): p is PieceType => !!p))
  return piece ? options.find((m) => m.promotion === piece) ?? null : null
}
