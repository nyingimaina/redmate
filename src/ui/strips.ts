// Player strips: one above and one below the board. Name, whose turn, captured pieces and material lead.
// Plain DOM like the rest of the game; the page shell only decides where the two strips sit.
import { materialOf } from '../core/material'
import type { BoardState, Color, PieceType, PlyEvent } from '../core/types'

const GLYPH: Record<PieceType, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
const NAME: Record<Color, string> = { w: 'White', b: 'Black' }

export class Strips {
  private plies: PlyEvent[] = []
  private board?: BoardState
  private orientation: Color = 'w'
  private names: Record<Color, string> = NAME
  private turn: Color | null = 'w'
  private winner: Color | 'draw' | null = null

  constructor(private top: HTMLElement, private bottom: HTMLElement) {
    for (const el of [top, bottom]) {
      el.classList.add('bc-strip')
      el.innerHTML = '<span class="sw" aria-hidden="true">\u265a\uFE0E</span><span class="who"><span class="nm"></span><span class="sub"><span class="caps"></span><span class="lead"></span></span></span><span class="clk" hidden></span>'
    }
  }

  /** New game: names per colour, and which colour sits at the bottom (the viewer). */
  reset(orientation: Color, names: Record<Color, string>) {
    this.plies = []
    this.board = undefined
    this.orientation = orientation
    this.names = names
    this.turn = 'w'
    this.winner = null
    this.render()
  }

  /** Called for every ply, including history replayed when joining a game. */
  ply(ev: PlyEvent) {
    this.plies.push(ev)
    this.board = ev.boardAfter
    this.turn = ev.mover === 'w' ? 'b' : 'w'
    this.render()
    if (ev.captured) this.cheer(ev.mover, ev.captured.piece.type)
  }

  /** A piece has just been taken: it lands in the taker's row with a flourish, timed to follow the blow. */
  private cheer(taker: Color, type: PieceType) {
    if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const row = [this.top, this.bottom].find((el) => el.dataset.side === taker)
    const got = Array.from(row?.querySelectorAll<HTMLElement>('.cap') ?? []).filter((c) => c.textContent === GLYPH[type] + '\uFE0E').pop()
    if (!row || !got) return
    const delay = 650
    got.animate([{ transform: 'translateY(-14px) scale(3.2)', opacity: 0 }, { transform: 'translateY(0) scale(.85)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 520, delay, easing: 'ease-out', fill: 'backwards' })
    row.querySelector('.lead')!.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.7)' }, { transform: 'scale(1)' }], { duration: 420, delay: delay + 200 })
    row.animate([{ backgroundColor: 'transparent' }, { backgroundColor: 'color-mix(in srgb, var(--accent) 26%, transparent)', offset: 0.3 }, { backgroundColor: 'transparent' }], { duration: 900, delay })
    // a small flat burst around the new trophy
    const box = row.getBoundingClientRect(), at = got.getBoundingClientRect()
    for (let i = 0; i < 10; i++) {
      const bit = document.createElement('i')
      bit.className = 'bc-confetti'
      bit.style.left = `${at.left - box.left + at.width / 2}px`
      bit.style.top = `${at.top - box.top + at.height / 2}px`
      row.appendChild(bit)
      const angle = (i / 10) * Math.PI * 2, far = 18 + (i % 3) * 9
      bit.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(angle) * far * 2}px,${Math.sin(angle) * far}px) scale(.3)`, opacity: 0 }], { duration: 600, delay: delay + 320, easing: 'ease-out', fill: 'both' })
        .finished.then(() => bit.remove(), () => bit.remove())
    }
  }

  over(result: Color | 'draw') {
    this.turn = null
    this.winner = result
    this.render()
  }

  /** Show each side's remaining time; undefined hides the clocks (untimed game). */
  clocks(text: Record<Color, string> | undefined, low: Color | null) {
    for (const el of [this.top, this.bottom]) {
      const c = el.dataset.side as Color
      const clk = el.querySelector<HTMLElement>('.clk')!
      clk.hidden = !text
      clk.textContent = text?.[c] ?? ''
      clk.classList.toggle('low', low === c)
    }
  }

  private render() {
    const m = this.board ? materialOf(this.board, this.plies) : undefined
    this.fill(this.top, this.orientation === 'w' ? 'b' : 'w', m)
    this.fill(this.bottom, this.orientation, m)
  }

  private fill(el: HTMLElement, c: Color, m: ReturnType<typeof materialOf> | undefined) {
    const other: Color = c === 'w' ? 'b' : 'w'
    el.dataset.side = c
    el.classList.toggle('turn-on', this.turn === c)
    el.classList.toggle('winner', this.winner === c)
    el.querySelector('.sw')!.className = `sw ${c === 'w' ? 'white' : 'black'}`
    el.querySelector('.nm')!.textContent = this.names[c] + (this.winner === c ? ' · wins' : this.winner === 'draw' ? ' · draw' : this.turn === c ? ' · to move' : '')
    // Pieces this side has taken: the other colour's losses, shown in the other colour.
    const caps = el.querySelector('.caps')!
    caps.replaceChildren(...(m?.lost[other] ?? []).map(t => {
      const s = document.createElement('span')
      s.className = `cap ${other === 'w' ? 'white' : 'black'}`
      s.textContent = GLYPH[t] + '\uFE0E'
      return s
    }))
    const lead = el.querySelector('.lead')!
    lead.textContent = m?.lead?.side === c ? `+${m.lead.points}` : ''
    el.setAttribute('aria-label', `${this.names[c]}${m?.lead?.side === c ? `, ahead by ${m.lead.points}` : ''}`)
  }
}
