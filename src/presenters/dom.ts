// Presenter #0: DOM + Web Animations. Unicode pieces, CSS/WAAPI effects, zero assets.
// It implements the Presenter contract only: it never decides rules, it just shows events.
import { describeFinisher, pieceName } from '../core/finishers'
import { isKingSquare } from './entry'
import type {
  BoardState, Color, GameEvent, LegalMove, PieceRef, PieceType, PlyEvent, Presenter, Roster, Square,
} from '../core/types'

import type { GoreLevel, Past, StyledPresenter, WeaponPack } from './types'
import { choosePromotion } from './promotion'
import { checkOn, type Check } from '../core/check'
import { captureCues, CRACK, CueRunner, moveCues, planCapture, planFinale, shards } from './choreo'
export type { GoreLevel } from './types'

const GLYPH: Record<PieceType, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
const FILES = 'abcdefgh'

const sqPos = (sq: Square, flip: boolean) => {
  const f = FILES.indexOf(sq[0]!)
  const r = Number(sq[1]) - 1
  const col = flip ? 7 - f : f
  const row = flip ? r : 7 - r
  return { left: col * 12.5, top: row * 12.5 }
}

// Attacker motion by style id (applied as transforms on top of the lunge).
const ATTACK_FX: Record<string, Keyframe[]> = {
  stab: [{ transform: 'translate(0,0)' }, { transform: 'translate(-12%,8%) scale(.9)' }, { transform: 'translate(10%,-8%) scale(1.15)' }, { transform: 'translate(0,0)' }],
  pitchfork: [{ transform: 'rotate(0)' }, { transform: 'rotate(-25deg) scale(.9)' }, { transform: 'rotate(15deg) scale(1.2)' }, { transform: 'rotate(0)' }],
  trample: [{ transform: 'scale(1)' }, { transform: 'scale(1.3) rotate(-8deg)' }, { transform: 'scale(1.1) rotate(8deg)' }, { transform: 'scale(1)' }],
  lance: [{ transform: 'translateX(0)' }, { transform: 'translateX(-20%) scaleX(.8)' }, { transform: 'translateX(15%) scaleX(1.4)' }, { transform: 'translateX(0)' }],
  hex: [{ transform: 'scale(1) rotate(0)' }, { transform: 'scale(1.35) rotate(10deg)' }, { transform: 'scale(.95) rotate(-6deg)' }, { transform: 'scale(1) rotate(0)' }],
  smite: [{ transform: 'translateY(0)' }, { transform: 'translateY(-60%) scale(1.3)' }, { transform: 'translateY(10%) scale(.9)' }, { transform: 'translateY(0)' }],
  crush: [{ transform: 'scale(1)' }, { transform: 'scale(1.5, 1.7)' }, { transform: 'scale(1.1, .7)' }, { transform: 'scale(1)' }],
  rubble: [{ transform: 'translateY(0)' }, { transform: 'translateY(-70%) scale(1.2)' }, { transform: 'translateY(15%) scale(1.1,.8)' }, { transform: 'translateY(0)' }],
  slash: [{ transform: 'rotate(0)' }, { transform: 'rotate(-80deg) scale(1.2)' }, { transform: 'rotate(100deg) scale(1.2)' }, { transform: 'rotate(0)' }],
  sever: [{ transform: 'rotate(0) scale(1)' }, { transform: 'rotate(-140deg) scale(1.4)' }, { transform: 'rotate(220deg) scale(1.4)' }, { transform: 'rotate(0) scale(1)' }],
  cleave: [{ transform: 'rotate(0) translateY(0)' }, { transform: 'rotate(-30deg) translateY(-45%) scale(1.3)' }, { transform: 'rotate(10deg) translateY(25%) scale(1.2,.85)' }, { transform: 'rotate(0) translateY(0)' }],
  shoot: [{ transform: 'translateX(0) scale(1)' }, { transform: 'translateX(-10%) scale(.9)' }, { transform: 'translateX(8%) scale(1.15)' }, { transform: 'translateX(0) scale(1)' }],
  pin: [{ transform: 'rotate(0) scale(1)' }, { transform: 'rotate(-12deg) scale(.9)' }, { transform: 'rotate(6deg) scale(1.25)' }, { transform: 'rotate(0) scale(1)' }],
  throttle: [{ transform: 'translateX(0)' }, { transform: 'translateX(-6%)' }, { transform: 'translateX(6%)' }, { transform: 'translateX(-6%)' }, { transform: 'translateX(0)' }],
  smash: [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-50%) scale(1.4)' }, { transform: 'translateY(10%) scale(1.2,.8)' }, { transform: 'translateY(0) scale(1)' }],
}

// Victim death by id.
const DEATH_FX: Record<string, Keyframe[]> = {
  splat: [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.6,.15)', opacity: 1 }, { transform: 'scale(2.2,.05)', opacity: 0 }],
  burst: [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.5)', opacity: 1 }, { transform: 'scale(.1)', opacity: 0 }],
  unhorse: [{ transform: 'rotate(0)', opacity: 1 }, { transform: 'rotate(90deg) translateY(30%)', opacity: 1 }, { transform: 'rotate(90deg) translateY(30%)', opacity: 0 }],
  ragdoll: [{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: 'translate(60%,-120%) rotate(540deg)', opacity: 0 }],
  dissolve: [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.5)', opacity: 0 }],
  unfrock: [{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-160%) scale(.6)', opacity: 0 }],
  crumble: [{ transform: 'scale(1) skewX(0)', opacity: 1 }, { transform: 'scale(.9,.6) skewX(12deg)', opacity: 1 }, { transform: 'scale(.6,.1) skewX(25deg)', opacity: 0 }],
  collapse: [{ transform: 'rotate(0) translateY(0)', opacity: 1 }, { transform: 'rotate(12deg) translateY(50%)', opacity: 0 }],
  scream: [{ transform: 'translateX(0) scale(1)', opacity: 1 }, { transform: 'translateX(-6%) scale(1.3)', opacity: 1 }, { transform: 'translateX(6%) scale(1.5)', opacity: 1 }, { transform: 'scale(0)', opacity: 0 }],
  shatter: [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.5) rotate(4deg)', opacity: 1 }, { transform: 'scale(2.1) rotate(-6deg)', opacity: 0 }],
  dethrone: [{ transform: 'rotate(0) translateY(0)', opacity: 1 }, { transform: 'rotate(-35deg) translateY(10%)', opacity: 1 }, { transform: 'rotate(-80deg) translateY(60%)', opacity: 0 }],
  topple: [{ transform: 'rotate(0)', transformOrigin: '50% 100%', opacity: 1 }, { transform: 'rotate(90deg)', transformOrigin: '50% 100%', opacity: 0 }],
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a)

export class DomPresenter implements StyledPresenter {
  gore: GoreLevel = 'full'
  /** Which weapon names to show (historical or sci-fi re-skin). Cosmetic and local-only. */
  pack: WeaponPack = 'real'
  /** Skip every animation: the "always skip" accessibility/fatigue setting. */
  alwaysSkip = false
  tempo = 1.5
  orientation: Color = 'w'
  onPly?: (ev: PlyEvent) => void
  handOver?: (ev: PlyEvent) => boolean
  /** The mating move, while the ending has it and the board has not caught up. */
  private handed?: PlyEvent
  private handTimer?: ReturnType<typeof setTimeout>

  private root!: HTMLElement
  private wrap!: HTMLElement
  private board!: HTMLElement
  private piecesEl!: HTMLElement
  private decals!: HTMLElement
  private fx!: HTMLElement
  private statusEl!: HTMLElement
  private pieces = new Map<Square, HTMLElement>()
  private squares = new Map<Square, HTMLElement>()
  private roster?: Roster
  private warmed = false
  private last: BoardState = {}
  private marks: { from?: Square; to?: Square; check?: Square } = {}

  private playing = false
  private skipP: Promise<void> = Promise.resolve()
  private skipRes: () => void = () => {}
  private skipFlag = false
  private running = new Set<Animation>()

  private asking = false
  private past?: Past // an earlier position is on show
  private tapped?: Square // a tap made to hurry an animation along: it selects once it is our turn
  onCue?: (id: string) => void
  private cues = new CueRunner()
  private fallenSq?: Square
  private roles = new Map<Square, 'win' | 'lose'>()
  private pick?: { legal: LegalMove[]; resolve: (m: LegalMove) => void; selected?: Square }

  init(container: HTMLElement) {
    this.root = container
    container.innerHTML = `
      <div class="bc-wrap">
        <div class="bc-board"></div>
        <div class="bc-decals"></div>
        <div class="bc-pieces"></div>
        <div class="bc-fx"></div>
      </div>
      <div class="bc-status"></div>`
    this.wrap = container.querySelector('.bc-wrap')!
    this.board = container.querySelector('.bc-board')!
    this.decals = container.querySelector('.bc-decals')!
    this.piecesEl = container.querySelector('.bc-pieces')!
    this.fx = container.querySelector('.bc-fx')!
    this.statusEl = container.querySelector('.bc-status')!
    this.buildSquares()

    this.wrap.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest('[data-sq]') as HTMLElement | null
      if (this.playing) {
        // Mid-animation the tap lands on whatever is flying about, so go by where it was.
        const under = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.classList.contains('bc-sq')) as HTMLElement | undefined
        this.tapped = under?.dataset.sq
        return this.skip()
      }
      if (t && !this.past) this.onSquare(t.dataset.sq!)
    })
    window.addEventListener('keydown', this.onKey)
  }

  private onKey = (e: KeyboardEvent) => {
    if (this.playing && (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape')) {
      e.preventDefault()
      this.skip()
    }
  }

  destroy() {
    clearTimeout(this.handTimer)
    this.cues.cancel()
    window.removeEventListener('keydown', this.onKey)
    this.cleanup()
    this.root.innerHTML = ''
  }

  private buildSquares() {
    this.board.innerHTML = ''
    this.squares.clear()
    const flip = this.orientation === 'b'
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const f = flip ? 7 - col : col
        const r = flip ? row : 7 - row
        const sq = FILES[f]! + (r + 1)
        const el = document.createElement('div')
        el.className = 'bc-sq ' + ((f + r) % 2 === 0 ? 'dark' : 'light')
        el.dataset.sq = sq
        this.board.appendChild(el)
        this.squares.set(sq, el)
      }
    }
  }

  setOrientation(c: Color) {
    this.orientation = c
    this.buildSquares()
    this.setPosition(this.last)
  }

  clearDecals() {
    this.decals.innerHTML = ''
  }

  setRoster(roster: Roster) {
    this.roster = roster
    clearTimeout(this.handTimer)
    this.handed = undefined
    this.fallenSq = undefined // a new game starts upright and quiet
    this.marks = {} // and on a clean board
    this.past = this.tapped = undefined
    this.roles.clear()
  }

  setStatus(text: string) {
    this.statusEl.textContent = text
  }

  review(past?: Past) {
    this.past = past
    if (this.pick) this.pick.selected = undefined
    this.wrap.classList.toggle('reviewing', !!past)
    this.render()
  }

  setPosition(board: BoardState) {
    this.last = board
    this.past = undefined
    this.wrap.classList.remove('reviewing')
    this.render()
  }

  private render() {
    const board = this.past?.board ?? this.last
    this.piecesEl.innerHTML = ''
    this.pieces.clear()
    for (const [sq, p] of Object.entries(board)) {
      const el = this.makePiece(p, sq)
      this.piecesEl.appendChild(el)
      this.pieces.set(sq, el)
      const role = this.past ? undefined : this.roles.get(sq)
      if (role) { el.classList.add(role === 'win' ? 'bc-cheer' : 'bc-mourn'); el.style.animationDelay = `${((sq.charCodeAt(0) * 7 + sq.charCodeAt(1) * 3) % 10) * 70}ms` }
      if (sq === this.fallenSq && !this.past) el.classList.add('bc-fallen')
    }
    this.paintMarks()
    if (!this.warmed) {
      this.warmed = true
      this.warm()
    }
  }

  /** Pre-creates the layers and glyph textures the first capture needs, invisibly. */
  private warm() {
    requestAnimationFrame(() => {
      const nodes: HTMLElement[] = []
      const banner = document.createElement('div')
      banner.className = 'bc-banner full'
      banner.innerHTML = '<b>WARM UP</b><i>warm up</i>'
      nodes.push(banner)
      for (let i = 0; i < 6; i++) {
        const p = document.createElement('div')
        p.className = 'bc-particle'
        p.style.cssText = 'left:50%;top:50%;width:8px;height:8px;background:#b00010;border-radius:50%'
        nodes.push(p)
      }
      for (const n of nodes) { n.style.opacity = '0'; this.fx.appendChild(n) }
      const anims = nodes.map((n) => n.animate([{ opacity: 0.01, transform: n === banner ? 'translate(-50%,-50%) scale(1)' : 'translate(0,0)' }, { opacity: 0.02, transform: n === banner ? 'translate(-50%,-50%) scale(1.05)' : 'translate(6px,6px)' }], { duration: 250 }))
      this.piecesEl.firstElementChild?.animate([{ transform: 'rotate(0) scale(1)' }, { transform: 'rotate(1deg) scale(1.01)' }], { duration: 250 })
      setTimeout(() => { anims.forEach((a) => a.cancel()); nodes.forEach((n) => n.remove()) }, 300)
    })
  }

  private makePiece(p: PieceRef, sq: Square) {
    const el = document.createElement('div')
    el.className = `bc-piece ${p.color === 'w' ? 'white' : 'black'}`
    el.textContent = GLYPH[p.type] + '\uFE0E'
    el.dataset.p = p.type // styles may dress each rank differently
    el.dataset.sq = sq
    const ch = p.id ? this.roster?.characters[p.id] : undefined
    if (ch) el.title = `${p.color === 'w' ? 'White' : 'Black'} ${pieceName(p.type).toLowerCase()} · ${this.pack === 'scifi' ? ch.weapon.scifi : ch.weapon.real}`
    this.place(el, sq)
    return el
  }

  private place(el: HTMLElement, sq: Square) {
    const { left, top } = sqPos(sq, this.orientation === 'b')
    el.style.left = left + '%'
    el.style.top = top + '%'
  }

  private paintMarks() {
    for (const [sq, el] of this.squares) {
      const marks: { from?: Square; to?: Square; check?: Square } = this.past ?? this.marks
      el.classList.toggle('last', sq === marks.from || sq === marks.to)
      el.classList.toggle('check', sq === marks.check)
      el.classList.remove('sel', 'target')
    }
    if (this.pick?.selected) {
      this.squares.get(this.pick.selected)?.classList.add('sel')
      for (const m of this.pick.legal) {
        if (m.from === this.pick.selected) this.squares.get(m.to)?.classList.add('target')
      }
    }
  }

  enter(delay: (sq: Square) => number, ms: number) {
    const anims = [...this.pieces].map(([sq, el]) => {
      // Each army comes over its own edge, hits its square, and jabs at the other side.
      const home = sqPos(sq, this.orientation === 'b').top < 50 ? -1 : 1
      const at = (squares: number) => `0 ${home * squares * 100}%`
      return el.animate(
        [{ translate: at(4.5), opacity: 0, easing: 'cubic-bezier(.5,0,.9,.6)' }, { opacity: 1, offset: 0.2 }, { translate: at(0), scale: '1.16', offset: 0.7 }, { translate: at(isKingSquare(sq) ? -0.42 : -0.2), scale: '1.08', offset: 0.84 }, { translate: at(0), scale: '1', opacity: 1 }],
        { duration: ms, delay: delay(sq), fill: 'backwards' })
    })
    // The whole board takes the kings' landing.
    anims.push(this.wrap.animate([{ translate: '0 0' }, { translate: '0 5px' }, { translate: '0 -4px' }, { translate: '0 2px' }, { translate: '0 0' }], { duration: 220, delay: delay('e1') + ms * 0.7 }))
    return () => { for (const x of anims) x.finish() }
  }

  // ---------------- input ----------------
  pickMove(legal: LegalMove[], _turn: Color, _fen: string): Promise<LegalMove> {
    return new Promise((resolve) => {
      this.pick = { legal, resolve, selected: legal.find((m) => m.from === this.tapped)?.from }
      this.tapped = undefined
      this.paintMarks()
    })
  }

  private onSquare(sq: Square) {
    const p = this.pick
    if (!p) return
    const movable = new Set(p.legal.map((m) => m.from))
    if (p.selected) {
      const options = p.legal.filter((m) => m.from === p.selected && m.to === sq)
      if (options.length) {
        void this.confirm(p, options)
        return
      }
    }
    p.selected = movable.has(sq) && sq !== p.selected ? sq : undefined
    this.paintMarks()
  }

  /** Resolve a move, asking which piece to promote to when more than one option exists. */
  private async confirm(pk: NonNullable<typeof this.pick>, options: LegalMove[]) {
    if (this.asking) return
    this.asking = true
    const color = this.last[options[0]!.from]?.color ?? 'w'
    const choice = await choosePromotion(color, options)
    this.asking = false
    if (!choice || this.pick !== pk) { pk.selected = undefined; this.paintMarks(); return } // cancelled: back to selecting
    this.pick = undefined
    this.paintMarks()
    pk.resolve({ from: choice.from, to: choice.to, promotion: choice.promotion })
  }

  // ---------------- animation plumbing ----------------
  skip() {
    this.skipFlag = true
    this.cues.cancel()
    this.onCue?.('stop')
    this.skipRes()
  }

  private beginSkip() {
    this.skipFlag = false
    this.skipP = new Promise<void>((r) => (this.skipRes = r))
  }

  private wait(ms: number) {
    return Promise.race([new Promise<void>((r) => setTimeout(r, ms)), this.skipP])
  }

  private anim(el: Element, kf: Keyframe[], opts: KeyframeAnimationOptions) {
    const a = el.animate(kf, { fill: 'forwards', ...opts })
    this.running.add(a)
    return Promise.race([a.finished.then(() => {}, () => {}), this.skipP])
  }

  private cleanup() {
    for (const a of this.running) a.cancel()
    this.running.clear()
    this.fx.innerHTML = ''
  }

  // ---------------- playback ----------------
  async play(ev: GameEvent): Promise<void> {
    this.paintMarks()
    if (ev.kind === 'gameover') {
      const fp = planFinale(ev)
      this.onCue?.(fp.cue)
      const handed = this.handed
      this.handed = undefined
      if (handed) { // the ending is covering the board: bring it up to date once it has
        this.setStatus(`${ev.result === 'w' ? 'White' : 'Black'} wins by ${ev.reason}`)
        this.handTimer = setTimeout(() => {
          this.fallenSq = ev.loserKing
          this.marks = { from: handed.from, to: handed.to, check: ev.loserKing }
          this.setPosition(ev.boardAfter)
        }, 900)
        return
      }
      if (ev.loserKing) this.fallenSq = ev.loserKing
      this.roles.clear()
      for (const sq of fp.winners) this.roles.set(sq, 'win')
      for (const sq of fp.losers) this.roles.set(sq, 'lose')
      this.setStatus(ev.result === 'draw' ? `Draw (${ev.reason})` : `${ev.result === 'w' ? 'White' : 'Black'} wins by ${ev.reason}`)
      this.setPosition(ev.boardAfter)
      if (ev.result !== 'draw' && this.gore !== 'off') { void this.shake(); this.flash('rgba(255,255,255,.5)') }
      void this.banner(fp.title, fp.line, this.gore, '40%')
      return
    }
    this.tapped = undefined
    this.onPly?.(ev)
    const still = this.alwaysSkip || document.hidden // nobody is watching: don't stall the game
    if (ev.mate && !still && this.handOver?.(ev)) { this.handed = ev; return }
    this.playing = !still
    this.beginSkip()
    const check = ev.check && !ev.mate ? checkOn(ev.boardAfter, ev.mover === 'w' ? 'b' : 'w') : undefined
    try {
      if (!still) {
        if (ev.captured) await this.playCapture(ev)
        else await this.playMove(ev)
        if (ev.mate && !this.skipFlag) await this.playMate(ev)
      }
      if (check) { // heard even by someone who is looking elsewhere
        this.onCue?.('check')
        if (!still && !this.skipFlag) await this.playCheck(check, ev)
      }
    } finally {
      this.playing = false
      this.cleanup()
      if (ev.mate) this.fallenSq = ev.mate.square
      this.marks = {
        from: ev.from, to: ev.to,
        check: ev.check ? Object.entries(ev.boardAfter).find(([, p]) => p.type === 'k' && p.color !== ev.mover)?.[0] : undefined,
      }
      this.setPosition(ev.boardAfter)
    }
  }

  private async slide(el: HTMLElement, to: Square, ms: number, easing = 'ease-in-out') {
    const flip = this.orientation === 'b'
    const a = sqPos(el.dataset.sq!, flip)
    const b = sqPos(to, flip)
    // A piece is exactly one square wide, so translate percentages are measured in squares.
    const dx = ((b.left - a.left) / 12.5) * 100
    const dy = ((b.top - a.top) / 12.5) * 100
    const anim = el.animate(
      [{ transform: 'translate(0,0)' }, { transform: `translate(${dx}%,${dy}%)` }],
      { duration: ms, easing },
    )
    this.running.add(anim)
    await Promise.race([anim.finished.then(() => {}, () => {}), this.skipP])
    if (!this.skipFlag) {
      // Commit the destination in the same frame the transform is dropped, so later effects
      // on this element start from the right square instead of snapping back.
      this.place(el, to)
      el.dataset.sq = to
    }
    anim.cancel()
  }

  private async playMove(ev: PlyEvent) {
    const el = this.pieces.get(ev.from)
    if (!el) return
    el.style.zIndex = '5'
    this.cues.run(moveCues(), this.onCue)
    const jobs: Promise<void>[] = [this.slide(el, ev.to, 240)]
    if (ev.castle) {
      const rook = this.pieces.get(ev.castle.rookFrom)
      if (rook) jobs.push(this.slide(rook, ev.castle.rookTo, 240))
    }
    await Promise.all(jobs)
  }

  /** The attacker rears and jabs at the king; the king flinches under a flash of its line of attack. */
  private async playCheck(check: Check, ev: PlyEvent) {
    this.cleanup()
    this.setPosition(ev.boardAfter) // the pieces where they now stand
    const king = this.pieces.get(check.king)
    if (!king) return
    const ms = 1000
    const to = this.center(check.king)
    const jobs: Promise<void>[] = []
    for (const sq of check.by) {
      const attacker = this.pieces.get(sq)
      if (!attacker) continue
      const from = this.center(sq)
      const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1
      const jab = (squares: number, scale: number) => `translate(${(dx / len) * squares * 100}%,${(dy / len) * squares * 100}%) scale(${scale})`
      attacker.style.zIndex = '7'
      jobs.push(this.anim(attacker, [
        { transform: jab(0, 1) }, { transform: jab(-0.18, 1.35), offset: 0.25 }, { transform: jab(0.45, 1.5), offset: 0.4 },
        { transform: jab(0.35, 1.4), offset: 0.7 }, { transform: jab(0, 1) },
      ], { duration: ms, easing: 'ease-in-out' }))
      const beam = document.createElement('div')
      beam.className = 'bc-beam'
      beam.style.cssText = `left:${from.x}px;top:${from.y}px;width:${len}px;rotate:${Math.atan2(dy, dx)}rad`
      this.fx.appendChild(beam)
      jobs.push(this.anim(beam, [{ opacity: 0, scale: '0 1' }, { opacity: 0, scale: '0 1', offset: 0.25 }, { opacity: 1, scale: '1 1', offset: 0.4 }, { opacity: 0.8, scale: '1 1', offset: 0.7 }, { opacity: 0, scale: '1 1' }], { duration: ms }))
    }
    const ring = document.createElement('div')
    ring.className = 'bc-ring'
    const { left, top } = sqPos(check.king, this.orientation === 'b')
    ring.style.cssText = `left:${left}%;top:${top}%`
    this.fx.appendChild(ring)
    jobs.push(this.anim(ring, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(2.6)' }], { duration: 460, delay: 360, iterations: 1, fill: 'both' }))
    king.style.zIndex = '6'
    const shudder = (x: number, r: number, s = 1.2) => ({ transform: `translateX(${x}%) rotate(${r}deg) scale(${s})`, filter: 'drop-shadow(0 0 8px #ff1a2e)' })
    jobs.push(this.anim(king, [shudder(0, 0, 1.35), shudder(-16, -16), shudder(14, 13), shudder(-11, -10), shudder(8, 7), shudder(-4, -3), { transform: 'none', filter: 'none' }], { duration: ms - 360, delay: 360 }))
    jobs.push(this.banner('Check!', `${ev.mover === 'w' ? 'Black' : 'White'} king under attack`, this.gore, to.y / this.wrap.clientWidth >= 0.5 ? '25%' : '75%', ms))
    await Promise.all(jobs)
  }

  private center(sq: Square) {
    const { left, top } = sqPos(sq, this.orientation === 'b')
    const w = this.wrap.clientWidth
    return { x: ((left + 6.25) / 100) * w, y: ((top + 6.25) / 100) * w }
  }

  private async playCapture(ev: PlyEvent) {
    const cap = ev.captured!
    const gore = this.gore
    const ch = this.roster?.characters
    const d = describeFinisher({
      id: cap.finisherId, color: ev.mover, attackerType: ev.piece.type, victimType: cap.piece.type,
      attacker: ev.attackerId ? ch?.[ev.attackerId] : undefined,
      pack: this.pack,
    })
    const attacker = this.pieces.get(ev.from)
    const victim = this.pieces.get(cap.square)
    if (!attacker || !victim) return
    attacker.style.zIndex = '6'
    victim.style.zIndex = '4'

    const plan0 = planCapture({ gore, victimScreenRow: Math.floor(sqPos(cap.square, this.orientation === 'b').top / 12.5), carved: true, tempo: this.tempo })
    // 1. Lunge at the victim.
    await this.slide(attacker, cap.square, plan0.lungeMs, 'cubic-bezier(.6,0,.9,.4)')
    if (this.skipped()) return

    // A breaking piece needs to be seen: strike, step back while it falls apart, then take the square.
    const back = plan0.crumble ? this.stepBack(attacker, ev.from, cap.square) : undefined
    await this.impact(attacker, victim, cap.square, d, plan0)
    if (this.skipped()) return
    if (back) await this.anim(attacker, [{ marginLeft: back.marginLeft, marginTop: back.marginTop }, { marginLeft: '0%', marginTop: '0%' }], { duration: 180, easing: 'ease-in-out' })
    back?.done()

    // 3. Attacker glides to its real destination (differs only for en passant).
    if (cap.square !== ev.to) await this.slide(attacker, ev.to, 160)
  }


  /** Attacker flourish + victim death + effects, in parallel. Used by captures AND by the checkmating blow on the king. */
  private async impact(attacker: HTMLElement, victim: HTMLElement, sq: Square, d: { attackId: string; deathId: string; title: string; line: string }, plan: ReturnType<typeof planCapture>) {
    const gore = this.gore
    const c = this.center(sq)
    this.cues.run(captureCues(plan, d.attackId, d.deathId), this.onCue)
    const jobs: Promise<void>[] = []
    jobs.push(this.anim(attacker, ATTACK_FX[d.attackId] ?? [{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: plan.attackMs }))
    jobs.push(this.crumble(victim, plan.deathMs, plan.deathDelayMs))
    if (plan.shake) jobs.push(this.shake())
    if (plan.flash) this.flash('rgba(255,255,255,.5)')
    if (plan.particles !== 'none') this.particles(c.x, c.y, plan.particles)
    // Keep the banner off the kill: show it on the half of the board away from the victim.
    const victimTop = sqPos(sq, this.orientation === 'b').top
    jobs.push(this.banner(d.title, d.line, gore, victimTop >= 50 ? '17%' : '83%', plan.bannerMs))
    await Promise.all(jobs)
  }

  /** The mating move's own finisher, played on the king (checkmate captures nothing, so it needs its own blow). */
  private async playMate(ev: PlyEvent) {
    const mate = ev.mate!
    const ch = this.roster?.characters
    const attacker = this.pieces.get(ev.from)
    const king = this.pieces.get(mate.square)
    if (!attacker || !king) return
    const d = describeFinisher({
      id: mate.finisherId, color: ev.mover, attackerType: ev.piece.type, victimType: 'k',
      attacker: ev.attackerId ? ch?.[ev.attackerId] : undefined,
      pack: this.pack,
    })
    attacker.style.zIndex = '6'
    king.style.zIndex = '4'
    await this.wait(this.gore === 'off' ? 120 : 380) // a beat: the king realises
    if (this.skipped()) return
    const plan = planCapture({ gore: this.gore, victimScreenRow: Math.floor(sqPos(mate.square, this.orientation === 'b').top / 12.5), carved: true, tempo: this.tempo })
    await this.impact(attacker, king, mate.square, d, plan)
  }

  /** Crack the victim into jagged copies of itself, hold a moment, then let them fall. */
  private crumble(victim: HTMLElement, ms: number, delay: number) {
    const size = victim.offsetWidth
    const jobs = shards().map((s) => {
      const bit = victim.cloneNode(true) as HTMLElement
      bit.style.clipPath = `polygon(${s.points.map(([x, y]) => `${x * 100}% ${y * 100}%`).join(',')})`
      bit.style.zIndex = '7'
      bit.style.opacity = '0'
      this.fx.appendChild(bit)
      const cx = s.points.reduce((n, p) => n + p[0], 0) / s.points.length - 0.5, cy = s.points.reduce((n, p) => n + p[1], 0) / s.points.length - 0.5
      const crack = `translate(${cx * size * 0.09}px,${cy * size * 0.09}px)`
      return this.anim(bit, [
        { opacity: 1, transform: 'translate(0,0) rotate(0)', offset: 0 },
        { opacity: 1, transform: crack, offset: CRACK * 0.5 },
        { opacity: 1, transform: crack, offset: CRACK + s.late, easing: 'cubic-bezier(.5,0,1,.6)' },
        { opacity: 0.9, transform: `translate(${s.dx * size}px,${s.dy * size}px) rotate(${s.spin}rad)`, offset: 0.85 },
        { opacity: 0, transform: `translate(${s.dx * size * 1.1}px,${s.dy * size}px) rotate(${s.spin}rad)`, offset: 1 },
      ], { duration: ms, delay })
    })
    const gone = victim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1, delay, fill: 'forwards' })
    this.running.add(gone)
    return Promise.all(jobs).then(() => {})
  }

  /** Offset an attacker most of a square back towards where it came from (margins are board-relative). */
  private stepBack(el: HTMLElement, from: Square, onto: Square) {
    const flip = this.orientation === 'b'
    const a = sqPos(from, flip), b = sqPos(onto, flip)
    const len = Math.hypot(b.left - a.left, b.top - a.top) || 1
    const marginLeft = `${((a.left - b.left) / len) * 12.5 * 0.7}%`, marginTop = `${((a.top - b.top) / len) * 12.5 * 0.7}%`
    const anim = el.animate([{ marginLeft: '0%', marginTop: '0%' }, { marginLeft, marginTop }], { duration: 140, easing: 'ease-out', fill: 'forwards' })
    this.running.add(anim)
    return { marginLeft, marginTop, done: () => anim.cancel() }
  }

  private skipped() {
    return this.skipFlag
  }

  // ---------------- effects ----------------
  private async banner(title: string, line: string, gore: GoreLevel, top: string, ms = gore === 'off' ? 450 : 1300) {
    const el = document.createElement('div')
    el.className = `bc-banner ${gore}`
    el.style.top = top
    el.innerHTML = `<b>${title}</b><i>${gore === 'off' ? '' : line}</i>`
    this.fx.appendChild(el)
    const small = gore === 'off'
    await Promise.race([
      this.anim(el, [
        { opacity: 0, transform: 'translate(-50%,-50%) scale(2.2)' },
        { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.12 },
        { opacity: 1, transform: 'translate(-50%,-50%) scale(1.04)', offset: 0.85 },
        { opacity: 0, transform: 'translate(-50%,-50%) scale(1.1)' },
      ], { duration: ms }),
    ])
  }

  private shake() {
    return this.anim(this.wrap, [
      { transform: 'translate(0,0)' }, { transform: 'translate(-8px,5px)' }, { transform: 'translate(7px,-6px)' },
      { transform: 'translate(-5px,-4px)' }, { transform: 'translate(4px,3px)' }, { transform: 'translate(0,0)' },
    ], { duration: 320 })
  }

  private flash(color: string) {
    const el = document.createElement('div')
    el.className = 'bc-flash'
    el.style.background = color
    this.fx.appendChild(el)
    void this.anim(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 400 })
  }

  private particles(x: number, y: number, kind: 'blood' | 'confetti' | 'dust') {
    const gore = kind === 'blood' ? 'full' : kind === 'confetti' ? 'cartoon' : 'dust'
    const n = gore === 'full' ? 26 : 20
    const frag = document.createDocumentFragment()
    const specs: { el: HTMLElement; kf: Keyframe[]; ms: number }[] = []
    const palette = gore === 'full' ? ['#b00010', '#d8001a', '#7a000b', '#ff2b3d'] : gore === 'dust' ? ['#d9cbb4', '#a8947a', '#7c6a55', '#efe6d4'] : ['#ffd23f', '#3bceac', '#ee4266', '#6c8cff', '#fff']
    for (let i = 0; i < n; i++) {
      const el = document.createElement('div')
      el.className = 'bc-particle'
      const s = rnd(4, gore === 'full' ? 13 : 9)
      el.style.cssText = `left:${x}px;top:${y}px;width:${s}px;height:${s}px;background:${palette[i % palette.length]};border-radius:${gore === 'full' ? '50%' : '2px'}`
      frag.appendChild(el)
      const ang = rnd(0, Math.PI * 2)
      const dist = rnd(30, 140)
      const dx = Math.cos(ang) * dist
      const dy = Math.sin(ang) * dist
      specs.push({
        el, ms: rnd(600, 1000),
        kf: [
          { transform: 'translate(0,0) scale(1)', opacity: 1 },
          { transform: `translate(${dx}px,${dy - 30}px) scale(1)`, opacity: 1, offset: 0.45 },
          { transform: `translate(${dx * 1.15}px,${dy + 90}px) scale(.4)`, opacity: 0 },
        ],
      })
    }
    this.fx.appendChild(frag)
    for (const s of specs) void this.anim(s.el, s.kf, { duration: s.ms, easing: 'ease-out' })
  }

  private decal(sq: Square) {
    if (this.decals.childElementCount > 14) this.decals.firstElementChild?.remove()
    const el = document.createElement('div')
    el.className = 'bc-decal'
    const { left, top } = sqPos(sq, this.orientation === 'b')
    el.style.left = left + '%'
    el.style.top = top + '%'
    el.style.transform = `rotate(${rnd(0, 360)}deg) scale(${rnd(0.9, 1.4)})`
    this.decals.appendChild(el)
    // Fade is its own animation (not in `running`), so it survives skips and cleanup.
    el.animate(
      [{ opacity: 0 }, { opacity: 0.85, offset: 0.08 }, { opacity: 0.14 }],
      { duration: 4500, delay: 120, easing: 'ease-out', fill: 'both' },
    )
  }
}
