// Presenter #1: Pixi (WebGL) 2D. Same Presenter contract as the DOM renderer; the core knows
// nothing about it. Visual identity: round tokens with a culture-coloured ring, particle
// physics for gore, and persistent blood stains that fade to a faint mark.
import { Application, Container, Graphics, Rectangle, Sprite, Text } from 'pixi.js'
import { describeFinisher } from '../core/finishers'
import { isKingSquare } from './entry'
import type {
  BoardState, Color, GameEvent, LegalMove, PieceRef, PieceType, PlyEvent, Roster, Square,
} from '../core/types'
import type { GoreLevel, Past, StyledPresenter, WeaponPack } from './types'
import { captureCues, CRACK, CueRunner, moveCues, planCapture, planFinale, shards } from './choreo'
import { appearanceOf } from '../rig/appearance'
import { attackClip, deathClip, REACTION_CLIPS } from '../rig/clips'
import type { PixiActor, PixiActorProvider } from '../rig/pixi/paperdoll'
import { choosePromotion } from './promotion'
import { boardColors } from '../ui/theme'
import { checkOn, type Check } from '../core/check'

const S = 100 // logical square size; the whole board is 800x800 and is scaled to fit
const W = S * 8
const FILES = 'abcdefgh'
const GLYPH: Record<PieceType, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
const FONT = "'Segoe UI Symbol', 'Noto Sans Symbols 2', 'Apple Symbols', serif"
const rnd = (a: number, b: number) => a + Math.random() * (b - a)

// ---------- easing ----------
const easeInOut = (p: number) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2)
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3)
const easeIn = (p: number) => p * p
const lunge = (p: number) => Math.pow(p, 2.2) // slow wind-up, fast hit

// ---------- keyframed "poses" (the Pixi equivalent of the DOM renderer's WAAPI keyframes) ----------
interface Pose { t: number; s?: number; sx?: number; sy?: number; r?: number; dx?: number; dy?: number; a?: number }
interface Resolved { sx: number; sy: number; r: number; dx: number; dy: number; a: number }
const REST: Resolved = { sx: 1, sy: 1, r: 0, dx: 0, dy: 0, a: 1 }

function resolve(p: Pose): Resolved {
  return { sx: p.sx ?? p.s ?? 1, sy: p.sy ?? p.s ?? 1, r: p.r ?? 0, dx: p.dx ?? 0, dy: p.dy ?? 0, a: p.a ?? 1 }
}
function sample(kfs: Pose[], t: number): Resolved {
  if (t <= kfs[0]!.t) return resolve(kfs[0]!)
  for (let i = 1; i < kfs.length; i++) {
    const b = kfs[i]!
    if (t <= b.t) {
      const a = kfs[i - 1]!
      const u = (t - a.t) / (b.t - a.t || 1)
      const A = resolve(a), B = resolve(b)
      return {
        sx: A.sx + (B.sx - A.sx) * u, sy: A.sy + (B.sy - A.sy) * u, r: A.r + (B.r - A.r) * u,
        dx: A.dx + (B.dx - A.dx) * u, dy: A.dy + (B.dy - A.dy) * u, a: A.a + (B.a - A.a) * u,
      }
    }
  }
  return resolve(kfs[kfs.length - 1]!)
}

const k = (t: number, o: Omit<Pose, 't'> = {}): Pose => ({ t, ...o })
const ATTACK_FX: Record<string, Pose[]> = {
  stab: [k(0), k(0.33, { dx: -0.12, dy: 0.08, s: 0.9 }), k(0.66, { dx: 0.1, dy: -0.08, s: 1.15 }), k(1)],
  pitchfork: [k(0), k(0.33, { r: -0.44, s: 0.9 }), k(0.66, { r: 0.26, s: 1.2 }), k(1)],
  trample: [k(0), k(0.33, { s: 1.3, r: -0.14 }), k(0.66, { s: 1.1, r: 0.14 }), k(1)],
  lance: [k(0), k(0.33, { dx: -0.2, sx: 0.8 }), k(0.66, { dx: 0.15, sx: 1.4 }), k(1)],
  hex: [k(0), k(0.33, { s: 1.35, r: 0.17 }), k(0.66, { s: 0.95, r: -0.1 }), k(1)],
  smite: [k(0), k(0.33, { dy: -0.6, s: 1.3 }), k(0.66, { dy: 0.1, s: 0.9 }), k(1)],
  crush: [k(0), k(0.33, { sx: 1.5, sy: 1.7 }), k(0.66, { sx: 1.1, sy: 0.7 }), k(1)],
  rubble: [k(0), k(0.33, { dy: -0.7, s: 1.2 }), k(0.66, { dy: 0.15, sx: 1.1, sy: 0.8 }), k(1)],
  slash: [k(0), k(0.33, { r: -1.4, s: 1.2 }), k(0.66, { r: 1.75, s: 1.2 }), k(1)],
  sever: [k(0), k(0.33, { r: -2.4, s: 1.4 }), k(0.66, { r: 3.8, s: 1.4 }), k(1)],
  cleave: [k(0), k(0.33, { r: -0.5, dy: -0.45, s: 1.3 }), k(0.66, { r: 0.17, dy: 0.25, sx: 1.2, sy: 0.85 }), k(1)],
  shoot: [k(0), k(0.33, { dx: -0.1, s: 0.9 }), k(0.66, { dx: 0.08, s: 1.15 }), k(1)],
  pin: [k(0), k(0.33, { r: -0.2, s: 0.9 }), k(0.66, { r: 0.1, s: 1.25 }), k(1)],
  throttle: [k(0), k(0.25, { dx: -0.06 }), k(0.5, { dx: 0.06 }), k(0.75, { dx: -0.06 }), k(1)],
  smash: [k(0), k(0.33, { dy: -0.5, s: 1.4 }), k(0.66, { dy: 0.1, sx: 1.2, sy: 0.8 }), k(1)],
}
const DEATH_FX: Record<string, Pose[]> = {
  splat: [k(0), k(0.5, { sx: 1.6, sy: 0.15 }), k(1, { sx: 2.2, sy: 0.05, a: 0 })],
  burst: [k(0), k(0.5, { s: 1.5 }), k(1, { s: 0.1, a: 0 })],
  unhorse: [k(0), k(0.5, { r: 1.57, dy: 0.3 }), k(1, { r: 1.57, dy: 0.3, a: 0 })],
  ragdoll: [k(0), k(1, { dx: 0.6, dy: -1.2, r: 9.4, a: 0 })],
  dissolve: [k(0), k(1, { s: 1.5, a: 0 })],
  unfrock: [k(0), k(1, { dy: -1.6, s: 0.6, a: 0 })],
  crumble: [k(0), k(0.5, { sx: 0.9, sy: 0.6 }), k(1, { sx: 0.6, sy: 0.1, a: 0 })],
  collapse: [k(0), k(1, { r: 0.21, dy: 0.5, a: 0 })],
  scream: [k(0), k(0.33, { dx: -0.06, s: 1.3 }), k(0.66, { dx: 0.06, s: 1.5 }), k(1, { s: 0, a: 0 })],
  shatter: [k(0), k(0.5, { s: 1.5 }), k(1, { s: 2.1, r: -0.1, a: 0 })],
  dethrone: [k(0), k(0.5, { r: -0.6, dy: 0.1 }), k(1, { r: -1.4, dy: 0.6, a: 0 })],
  topple: [k(0), k(1, { r: 1.57, dy: 0.35, a: 0 })],
}

// ---------- helpers ----------

class PieceView extends Container {
  actor?: PixiActor
  busy = false // a scripted clip owns the limbs; idle must not touch them
  sq: Square = ''
  bx = 0
  by = 0
}

interface Tw {
  t: number
  dur: number
  fn: (p: number) => void
  ease: (p: number) => number
  res: () => void
  skippable: boolean
}
interface Particle { g: Graphics; vx: number; vy: number; vr: number; life: number; max: number }

export class PixiPresenter implements StyledPresenter {
  gore: GoreLevel = 'full'
  pack: WeaponPack = 'real'
  alwaysSkip = false
  tempo = 1.5
  orientation: Color = 'w'
  onPly?: (ev: PlyEvent) => void
  handOver?: (ev: PlyEvent) => boolean
  /** The mating move, while the ending has it and the board has not caught up. */
  private handed?: PlyEvent
  private handTimer?: ReturnType<typeof setTimeout>
  onCue?: (id: string) => void
  private cues = new CueRunner()
  private fallenSq?: Square // the checkmated king stays down
  private finale?: { role: Map<Square, 'win' | 'lose'>; start: number }
  /** When set, pieces are jointed characters from this provider instead of glyph tokens. */
  provider?: PixiActorProvider
  private clock = 0

  private app!: Application
  private root!: HTMLElement
  private statusEl!: HTMLElement
  private ro?: ResizeObserver
  private world = new Container()
  private boardLayer = new Container()
  private decalLayer = new Container()
  private marksLayer = new Graphics()
  private piecesLayer = new Container()
  private fxLayer = new Container()
  private hover!: Text
  private coords: Text[] = []

  private roster?: Roster
  private last: BoardState = {}
  private pieces = new Map<Square, PieceView>()
  private marks: { from?: Square; to?: Square; check?: Square } = {}
  private asking = false
  private past?: Past // an earlier position is on show
  private tapped?: Square // a tap made to hurry an animation along: it selects once it is our turn
  private pick?: { legal: LegalMove[]; resolve: (m: LegalMove) => void; selected?: Square }

  private tws: Tw[] = []
  private particles: Particle[] = []
  private decals: Graphics[] = []
  private playing = false
  private skipFlag = false
  private destroyed = false

  // ================= lifecycle =================
  async init(container: HTMLElement) {
    this.root = container
    container.innerHTML = '<div class="bcp-wrap"></div><div class="bc-status"></div>'
    const wrap = container.querySelector('.bcp-wrap') as HTMLElement
    this.statusEl = container.querySelector('.bc-status') as HTMLElement
    const size = wrap.clientWidth || 640

    this.app = new Application()
    await this.app.init({
      width: size, height: size, antialias: true, backgroundAlpha: 0,
      resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true,
    })
    if (this.destroyed) return this.app.destroy(true)
    wrap.appendChild(this.app.canvas)

    this.world.addChild(this.boardLayer, this.decalLayer, this.marksLayer, this.piecesLayer, this.fxLayer)
    this.piecesLayer.sortableChildren = true
    this.world.eventMode = 'static'
    this.world.hitArea = new Rectangle(0, 0, W, W)
    this.world.on('pointertap', (e) => this.onTap(this.world.toLocal(e.global)))
    this.world.on('pointermove', (e) => this.onHover(this.world.toLocal(e.global)))
    this.app.stage.addChild(this.world)

    this.hover = new Text({ text: '', style: { fontFamily: 'system-ui, sans-serif', fontSize: 22, fill: 0xfff2d8, stroke: { color: 0x000000, width: 4 } } })
    this.hover.position.set(10, W - 34)
    this.hover.eventMode = 'none'
    this.world.addChild(this.hover)

    this.buildBoard()
    this.fit(size)
    this.ro = new ResizeObserver(() => this.fit(wrap.clientWidth))
    this.ro.observe(wrap)
    this.app.ticker.add((t) => this.update(t.deltaMS))
    window.addEventListener('keydown', this.onKey)
  }

  destroy() {
    clearTimeout(this.handTimer)
    this.destroyed = true
    this.cues.cancel()
    window.removeEventListener('keydown', this.onKey)
    this.ro?.disconnect()
    for (const tw of this.tws) tw.res()
    this.tws = []
    if (this.app?.renderer) this.app.destroy(true, { children: true })
    this.root.innerHTML = ''
  }

  private fit(size: number) {
    if (!size || !this.app?.renderer) return
    this.app.renderer.resize(size, size)
    this.world.scale.set(size / W)
  }

  private onKey = (e: KeyboardEvent) => {
    if (this.playing && (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape')) {
      e.preventDefault()
      this.skip()
    }
  }

  setOrientation(c: Color) {
    this.orientation = c
    this.buildBoard()
    this.setPosition(this.last)
  }

  setRoster(roster: Roster) {
    this.roster = roster
    clearTimeout(this.handTimer)
    this.handed = undefined
    this.fallenSq = undefined // a new game starts upright and quiet
    this.marks = {} // and on a clean board
    this.past = this.tapped = undefined
    this.finale = undefined
  }

  setStatus(text: string) {
    this.statusEl.textContent = text
  }

  // ================= geometry =================
  private cell(sq: Square) {
    const f = FILES.indexOf(sq[0]!)
    const r = Number(sq[1]) - 1
    const flip = this.orientation === 'b'
    return { col: flip ? 7 - f : f, row: flip ? r : 7 - r }
  }
  private center(sq: Square) {
    const { col, row } = this.cell(sq)
    return { x: (col + 0.5) * S, y: (row + 0.5) * S }
  }
  private squareAt(p: { x: number; y: number }): Square | undefined {
    const col = Math.floor(p.x / S), row = Math.floor(p.y / S)
    if (col < 0 || col > 7 || row < 0 || row > 7) return undefined
    const flip = this.orientation === 'b'
    return FILES[flip ? 7 - col : col]! + String((flip ? row : 7 - row) + 1)
  }

  // ================= board & pieces =================
  private buildBoard() {
    for (const c of this.boardLayer.removeChildren()) c.destroy()
    this.coords = []
    const flip = this.orientation === 'b'
    const g = new Graphics()
    const { light: LIGHT, dark: DARK } = boardColors()
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const f = flip ? 7 - col : col
        const r = flip ? row : 7 - row
        g.rect(col * S, row * S, S, S).fill((f + r) % 2 === 0 ? DARK : LIGHT)
      }
    }
    this.boardLayer.addChild(g)
    const label = (text: string, x: number, y: number, ax: number, ay: number) => {
      const t = new Text({ text, style: { fontFamily: 'system-ui, sans-serif', fontSize: 15, fill: 0x2a1b17 } })
      t.alpha = 0.55; t.anchor.set(ax, ay); t.position.set(x, y); t.eventMode = 'none'
      this.boardLayer.addChild(t)
    }
    for (let i = 0; i < 8; i++) {
      label(FILES[flip ? 7 - i : i]!, i * S + S - 5, W - 3, 1, 1)
      label(String(flip ? i + 1 : 8 - i), 4, i * S + 3, 0, 0)
    }
  }

  review(past?: Past) {
    this.past = past
    if (this.pick) this.pick.selected = undefined
    this.decalLayer.visible = !past
    this.render()
  }

  setPosition(board: BoardState) {
    this.last = board
    this.past = undefined
    this.decalLayer.visible = true
    this.render()
  }

  private render() {
    const board = this.past?.board ?? this.last
    for (const c of this.piecesLayer.removeChildren()) c.destroy({ children: true })
    this.pieces.clear()
    for (const [sq, p] of Object.entries(board)) {
      const v = this.makePiece(p, sq)
      this.piecesLayer.addChild(v)
      this.pieces.set(sq, v)
    }
    this.applyFallen()
    this.paintMarks()
  }

  enter(delay: (sq: Square) => number, ms: number) {
    const landing = new Set<() => void>()
    for (const [sq, v] of this.pieces) {
      let done = false
      const home = v.by < S * 4 ? -1 : 1, jab = isKingSquare(sq) ? 0.42 : 0.2
      const land = () => { done = true; v.position.y = v.by; v.alpha = 1; landing.delete(land) }
      landing.add(land)
      v.alpha = 0
      void this.tween(ms, (p) => {
        if (done || v.destroyed) return
        const u = Math.min(1, p / 0.7)
        v.alpha = Math.min(1, p / 0.2)
        v.position.y = v.by + home * S * (p < 0.7 ? 4.5 * (1 - u * u * u) : -jab * Math.sin(((p - 0.7) / 0.3) * Math.PI))
      }, { delay: delay(sq), ease: (p) => p }).then(() => { if (!v.destroyed) land() })
    }
    return () => { for (const land of [...landing]) land() }
  }

  /** Leave the checkmated king lying on its square. */
  private applyFallen() {
    const v = this.fallenSq && !this.past ? this.pieces.get(this.fallenSq) : undefined
    if (!v) return
    v.busy = true
    v.rotation = 1.45
    v.position.set(v.bx + 6, v.by + 26)
    v.alpha = 0.85
    v.zIndex = 1
    if (v.actor) { v.actor.expression('dead'); v.actor.play(deathClip('collapse'), 1) }
  }

  private makePiece(p: PieceRef, sq: Square) {
    const v = new PieceView()
    v.sq = sq
    if (this.provider) {
      const ch = p.id ? this.roster?.characters[p.id] : undefined
      v.actor = this.provider.create(appearanceOf(ch, p.type, p.color))
      v.addChild(v.actor.view)
      const c0 = this.center(sq)
      v.bx = c0.x; v.by = c0.y
      v.position.set(c0.x, c0.y)
      v.eventMode = 'none'
      return v
    }
    // No disc: the piece glyph sits directly on the square. An outline in the opposite tone
    // and a soft shadow keep it readable on both light and dark squares.
    const white = p.color === 'w'
    const glyph = new Text({
      text: GLYPH[p.type] + '\uFE0E',
      style: {
        fontFamily: FONT, fontSize: 82, fill: white ? 0xfff4e0 : 0x1a1013,
        stroke: { color: white ? 0x2a1b17 : 0xe8dcc8, width: white ? 5 : 3, join: 'round' },
        dropShadow: { color: 0x000000, alpha: 0.5, blur: 4, distance: 4, angle: Math.PI / 2.6 },
      },
    })
    glyph.anchor.set(0.5)
    glyph.position.set(0, 4)
    v.addChild(glyph)
    const c = this.center(sq)
    v.bx = c.x; v.by = c.y
    v.position.set(c.x, c.y)
    v.eventMode = 'none'
    return v
  }

  private paintMarks() {
    const g = this.marksLayer
    g.clear()
    const tint = (sq: Square | undefined, color: number, alpha: number) => {
      if (!sq) return
      const { col, row } = this.cell(sq)
      g.rect(col * S, row * S, S, S).fill({ color, alpha })
    }
    const marks: { from?: Square; to?: Square; check?: Square } = this.past ?? this.marks
    tint(marks.from, 0xffc800, 0.28)
    tint(marks.to, 0xffc800, 0.28)
    tint(marks.check, 0xdc0014, 0.55)
    const sel = this.pick?.selected
    if (sel) {
      tint(sel, 0x3cb4ff, 0.42)
      for (const m of this.pick!.legal) {
        if (m.from !== sel) continue
        const c = this.center(m.to)
        if (this.last[m.to]) g.circle(c.x, c.y, 44).stroke({ width: 6, color: 0x141414, alpha: 0.5 })
        else g.circle(c.x, c.y, 15).fill({ color: 0x141414, alpha: 0.45 })
      }
    }
  }

  private info(sq: Square | undefined) {
    const id = sq ? this.last[sq]?.id : undefined
    const ch = id ? this.roster?.characters[id] : undefined
    this.hover.text = ch ? `${ch.name} · ${ch.cultureName} · ${this.pack === 'scifi' ? ch.weapon.scifi : ch.weapon.real}` : ''
  }

  // ================= input =================
  pickMove(legal: LegalMove[], _turn: Color, _fen: string): Promise<LegalMove> {
    return new Promise((resolve) => {
      this.pick = { legal, resolve, selected: legal.find((m) => m.from === this.tapped)?.from }
      this.tapped = undefined
      this.paintMarks()
    })
  }

  private onHover(p: { x: number; y: number }) {
    if (!this.playing) this.info(this.squareAt(p))
  }

  private onTap(p: { x: number; y: number }) {
    const sq = this.squareAt(p)
    if (this.playing) { this.tapped = sq; return this.skip() }
    const pk = this.pick
    if (!sq || !pk || this.past) return
    const movable = new Set(pk.legal.map((m) => m.from))
    if (pk.selected) {
      const options = pk.legal.filter((m) => m.from === pk.selected && m.to === sq)
      if (options.length) {
        void this.confirm(pk, options)
        return
      }
    }
    pk.selected = movable.has(sq) && sq !== pk.selected ? sq : undefined
    this.info(sq)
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

  // ================= tween engine =================
  private tween(dur: number, fn: (p: number) => void, o: { delay?: number; ease?: (p: number) => number; persistent?: boolean } = {}) {
    return new Promise<void>((res) => {
      this.tws.push({ t: -(o.delay ?? 0), dur, fn, ease: o.ease ?? easeInOut, res, skippable: !o.persistent })
    })
  }

  private update(dt: number) {
    this.clock += dt
    if (this.provider || this.finale) this.animatePieces()
    for (const tw of [...this.tws]) {
      tw.t += dt
      if (tw.t < 0) continue
      const p = Math.min(1, tw.t / tw.dur)
      tw.fn(tw.ease(p))
      if (p >= 1) {
        this.tws.splice(this.tws.indexOf(tw), 1)
        tw.res()
      }
    }
    const sec = dt / 1000
    for (const pt of [...this.particles]) {
      pt.life += dt
      if (pt.life >= pt.max) {
        pt.g.destroy()
        this.particles.splice(this.particles.indexOf(pt), 1)
        continue
      }
      pt.vy += 1500 * sec // gravity, logical px/s^2
      pt.g.x += pt.vx * sec
      pt.g.y += pt.vy * sec
      pt.g.rotation += pt.vr * sec
      pt.g.alpha = 1 - easeIn(pt.life / pt.max)
    }
  }

  /** Per-frame life: idle breathing, or the end-of-game cheer / mourn loop for the survivors. */
  private animatePieces() {
    for (const [sq, v] of this.pieces) {
      if (sq === this.fallenSq && !this.past) continue
      const role = this.past ? undefined : this.finale?.role.get(sq)
      if (!role) { if (v.actor && !v.busy) v.actor.idle(this.clock); continue }
      const since = this.clock - this.finale!.start
      const w = Math.min(1, since / 500) // ease in from whatever pose they were in
      const phase = (since / (role === 'win' ? 700 : 2600) + (sq.charCodeAt(0) * 7 + sq.charCodeAt(1) * 3) * 0.137) % 1
      if (v.actor) {
        v.actor.expression(role === 'win' ? 'joy' : 'grief')
        v.actor.play(REACTION_CLIPS[role === 'win' ? 'cheer' : 'mourn'], phase, w)
      } else if (role === 'win') {
        v.position.y = v.by - Math.abs(Math.sin(phase * Math.PI * 2)) * 12 * w // token bounce
      } else {
        v.position.y = v.by + 4 * w
        v.alpha = 1 - 0.25 * w
      }
    }
  }

  skip() {
    this.skipFlag = true
    this.cues.cancel()
    this.onCue?.('stop')
    for (const tw of [...this.tws]) {
      if (!tw.skippable) continue
      this.tws.splice(this.tws.indexOf(tw), 1)
      tw.res()
    }
  }

  private cleanup() {
    this.tws = this.tws.filter((tw) => {
      if (tw.skippable) { tw.res(); return false }
      return true
    })
    for (const pt of this.particles) pt.g.destroy()
    this.particles = []
    for (const c of this.fxLayer.removeChildren()) c.destroy({ children: true })
    this.world.position.set(0, 0)
  }

  // ================= playback =================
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
      this.setStatus(ev.result === 'draw' ? `Draw (${ev.reason})` : `${ev.result === 'w' ? 'White' : 'Black'} wins by ${ev.reason}`)
      if (ev.loserKing) this.fallenSq = ev.loserKing
      this.setPosition(ev.boardAfter)
      const role = new Map<Square, 'win' | 'lose'>()
      for (const sq of fp.winners) role.set(sq, 'win')
      for (const sq of fp.losers) role.set(sq, 'lose')
      this.finale = { role, start: this.clock + 450 } // the survivors react a beat after the hit
      if (ev.result !== 'draw' && this.gore !== 'off') { void this.shake(); this.flash(0xffffff, 0.5) }
      void this.banner(fp.title, fp.line, this.gore, W / 2 - 60)
      return
    }
    this.tapped = undefined
    this.onPly?.(ev)
    const still = this.alwaysSkip || document.hidden // nobody is watching: don't stall the game
    if (ev.mate && !still && this.handOver?.(ev)) { this.handed = ev; return }
    this.playing = !still
    this.skipFlag = false
    this.info(undefined)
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

  private async slide(v: PieceView, to: Square, ms: number, ease = easeInOut) {
    const a = { x: v.bx, y: v.by }
    const b = this.center(to)
    const squares = Math.hypot(b.x - a.x, b.y - a.y) / S
    if (v.actor) { v.busy = true; if (Math.abs(b.x - a.x) > 1) v.actor.face(b.x - a.x) }
    await this.tween(ms, (p) => {
      v.position.set(a.x + (b.x - a.x) * p, a.y + (b.y - a.y) * p)
      v.actor?.walk(p * squares * Math.PI * 2.2)
    }, { ease })
    if (!this.skipFlag) { v.bx = b.x; v.by = b.y; v.sq = to; v.position.set(b.x, b.y) }
  }

  private applyPose(v: PieceView, kfs: Pose[], p: number) {
    const r = sample(kfs, p)
    v.position.set(v.bx + r.dx * S, v.by + r.dy * S)
    v.scale.set(r.sx, r.sy)
    v.rotation = r.r
    v.alpha = r.a
  }

  private async playMove(ev: PlyEvent) {
    const v = this.pieces.get(ev.from)
    if (!v) return
    v.zIndex = 5
    this.cues.run(moveCues(), this.onCue)
    const jobs = [this.slide(v, ev.to, 240)]
    if (ev.castle) {
      const rook = this.pieces.get(ev.castle.rookFrom)
      if (rook) jobs.push(this.slide(rook, ev.castle.rookTo, 240))
    }
    await Promise.all(jobs)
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
    attacker.zIndex = 6
    victim.zIndex = 4

    const plan = planCapture({ gore, victimScreenRow: this.cell(cap.square).row, carved: !this.provider, tempo: this.tempo })
    const atkChar = ev.attackerId ? ch?.[ev.attackerId] : undefined

    // 1. Lunge. A character faces its victim and the victim faces back.
    victim.actor?.face(attacker.bx - victim.bx)
    if (victim.actor) victim.busy = true
    await this.slide(attacker, cap.square, plan.lungeMs, lunge)
    if (this.skipFlag) return

    // A breaking piece needs to be seen: strike, step back while it falls apart, then take the square.
    const onto = { x: attacker.bx, y: attacker.by }
    if (plan.crumble) {
      const from = this.center(ev.from), len = Math.hypot(onto.x - from.x, onto.y - from.y) || 1
      attacker.bx += ((from.x - onto.x) / len) * S * 0.7
      attacker.by += ((from.y - onto.y) / len) * S * 0.7
      const to = { x: attacker.bx, y: attacker.by }
      void this.tween(140, (p) => attacker.position.set(onto.x + (to.x - onto.x) * p, onto.y + (to.y - onto.y) * p))
    }

    await this.impact(attacker, victim, cap.square, d, plan, atkChar?.weapon.class)
    if (this.skipFlag) return
    if (plan.crumble && cap.square === ev.to) await this.slide(attacker, ev.to, 180)

    // 3. En passant: the attacker lands on a different square than the victim's.
    if (cap.square !== ev.to) {
      attacker.scale.set(1); attacker.rotation = 0; attacker.alpha = 1
      await this.slide(attacker, ev.to, 160)
    }
  }


  /** Flourish + death + effects, in parallel. Used by captures AND by the checkmating blow on the king. */
  private async impact(attacker: PieceView, victim: PieceView, sq: Square, d: { attackId: string; deathId: string; title: string; line: string }, plan: ReturnType<typeof planCapture>, weaponClass: Parameters<typeof attackClip>[1]) {
    const gore = this.gore
    const c = this.center(sq)
    const atk = ATTACK_FX[d.attackId] ?? [k(0), k(0.5, { s: 1.3 }), k(1)]
    const dth = DEATH_FX[d.deathId] ?? [k(0), k(1, { a: 0 })]
    this.cues.run(captureCues(plan, d.attackId, d.deathId), this.onCue)
    attacker.actor?.expression('fierce')
    const aClip = attackClip(d.attackId, weaponClass)
    const dClip = deathClip(d.deathId)
    const jobs: Promise<void>[] = [
      this.tween(plan.attackMs, (p) => {
        if (attacker.actor) attacker.actor.play(aClip, p)
        else this.applyPose(attacker, atk, p)
      }),
      plan.crumble ? this.crumble(victim, plan.deathMs, plan.deathDelayMs) : this.tween(plan.deathMs, (p) => {
        if (victim.actor) {
          if (p > 0.15) victim.actor.expression(p > 0.6 ? 'dead' : 'shock')
          victim.actor.play(dClip, p)
        }
        this.applyPose(victim, dth, p)
      }, { delay: plan.deathDelayMs, ease: easeIn }),
    ]
    if (plan.shake) jobs.push(this.shake())
    if (plan.flash) this.flash(plan.flash.color, plan.flash.alpha)
    if (plan.particles !== 'none') this.burst(c.x, c.y, plan.particles === 'blood' ? 'full' : plan.particles === 'dust' ? 'off' : 'cartoon')
    if (plan.stain) this.stain(sq)
    jobs.push(this.banner(d.title, d.line, gore, plan.bannerOnTop ? 135 : W - 135, plan.bannerMs))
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
    attacker.zIndex = 6
    king.zIndex = 4
    attacker.actor?.face(king.bx - attacker.bx)
    king.actor?.face(attacker.bx - king.bx)
    if (attacker.actor) attacker.busy = true
    if (king.actor) { king.busy = true; king.actor.expression('shock') }
    await this.tween(this.gore === 'off' ? 120 : 380, () => {}) // a beat: the king realises
    if (this.skipFlag) return
    const plan = planCapture({ gore: this.gore, victimScreenRow: this.cell(mate.square).row, carved: !this.provider, tempo: this.tempo })
    const weapon = ev.attackerId ? ch?.[ev.attackerId]?.weapon.class : undefined
    await this.impact(attacker, king, mate.square, d, plan, weapon)
  }

  /** The attacker rears and jabs at the king; the king flinches under a flash of its line of attack. */
  private async playCheck(check: Check, ev: PlyEvent) {
    this.cleanup()
    this.setPosition(ev.boardAfter) // the pieces where they now stand
    const king = this.pieces.get(check.king)
    if (!king) return
    const ms = 1000, to = this.center(check.king)
    const between = (p: number, a: number, b: number) => Math.max(0, Math.min(1, (p - a) / (b - a)))
    const jobs: Promise<void>[] = []
    for (const sq of check.by) {
      const v = this.pieces.get(sq)
      if (!v) continue
      const dx = to.x - v.bx, dy = to.y - v.by, len = Math.hypot(dx, dy) || 1
      v.zIndex = 7
      v.busy = true
      v.actor?.face(dx)
      v.actor?.expression('fierce')
      const clip = attackClip('slash', 'blade')
      const beam = new Graphics().rect(0, -5, len, 10).fill(0xff1a2e)
      beam.position.set(v.bx, v.by)
      beam.rotation = Math.atan2(dy, dx)
      beam.alpha = 0
      this.fxLayer.addChild(beam)
      jobs.push(this.tween(ms, (p) => {
        const reach = -0.18 * between(p, 0, 0.25) + 0.63 * between(p, 0.25, 0.4) - 0.45 * between(p, 0.7, 1)
        v.position.set(v.bx + (dx / len) * reach * S, v.by + (dy / len) * reach * S)
        v.scale.set(1 + 0.45 * between(p, 0, 0.25) * (1 - between(p, 0.7, 1)))
        v.actor?.play(clip, p)
        beam.scale.x = between(p, 0.25, 0.4)
        beam.alpha = (p < 0.25 ? 0 : 0.85) * (1 - between(p, 0.7, 1))
      }, { ease: (p) => p }))
    }
    const ring = new Graphics().circle(0, 0, S / 2).stroke({ width: 8, color: 0xff1a2e })
    ring.position.set(to.x, to.y)
    this.fxLayer.addChild(ring)
    king.zIndex = 6
    king.busy = true
    king.actor?.expression('shock')
    jobs.push(this.tween(ms, (p) => {
      const u = between(p, 0.36, 0.82)
      ring.alpha = u > 0 ? 1 - u : 0
      ring.scale.set(0.6 + 2 * u)
      const shake = p < 0.36 ? 0 : (1 - between(p, 0.36, 1))
      king.position.set(king.bx + Math.sin(p * 55) * 14 * shake, king.by)
      king.rotation = Math.sin(p * 47) * 0.28 * shake
      king.scale.set(1 + 0.25 * shake)
    }, { ease: (p) => p }))
    void this.shake()
    jobs.push(this.banner('Check!', `${ev.mover === 'w' ? 'Black' : 'White'} king under attack`, this.gore, to.y >= W / 2 ? W * 0.25 : W * 0.75, ms))
    await Promise.all(jobs)
  }

  // ================= effects =================
  private async banner(title: string, line: string, gore: GoreLevel, y: number, ms = gore === 'off' ? 450 : 1300) {
    const small = gore === 'off'
    const palette = gore === 'cartoon'
      ? { fill: 0x6c8cff, stroke: 0xffffff, glow: 0x9aabcc, sub: 0xee4266 }
      : { fill: 0xffd23f, stroke: 0x5a0008, glow: 0xd8001a, sub: 0xff3b4a }
    const box = new Container()
    box.eventMode = 'none'
    const t = new Text({
      text: title,
      style: {
        fontFamily: "Impact, 'Arial Black', sans-serif", fontSize: small ? 26 : 58, fill: small ? 0xe8dcc8 : palette.fill,
        stroke: { color: palette.stroke, width: small ? 0 : 8 }, align: 'center', wordWrap: true, wordWrapWidth: 740, letterSpacing: 2,
        dropShadow: small ? undefined : { color: palette.glow, blur: 10, distance: 0, alpha: 0.9 },
      },
    })
    t.anchor.set(0.5, 0.5)
    box.addChild(t)
    if (!small && line) {
      const sub = new Text({
        text: line.toUpperCase(),
        style: { fontFamily: "Impact, 'Arial Black', sans-serif", fontSize: 24, fill: palette.sub, stroke: { color: 0x000000, width: 4 }, letterSpacing: 4, align: 'center', wordWrap: true, wordWrapWidth: 740 },
      })
      sub.anchor.set(0.5, 0.5)
      sub.y = t.height / 2 + 26
      box.addChild(sub)
    }
    box.position.set(W / 2, y)
    box.alpha = 0
    this.fxLayer.addChild(box)
    await this.tween(ms, (p) => {
      let s: number, a: number
      if (p < 0.12) { const u = p / 0.12; s = 2.2 - 1.2 * easeOut(u); a = u }
      else if (p < 0.85) { s = 1 + 0.04 * ((p - 0.12) / 0.73); a = 1 }
      else { const u = (p - 0.85) / 0.15; s = 1.04 + 0.06 * u; a = 1 - u }
      box.scale.set(s); box.alpha = a
    }, { ease: (p) => p })
  }

  /** Snapshot the victim, cut the picture into jagged pieces, crack it, then let them fall. */
  private async crumble(victim: PieceView, ms: number, delay: number) {
    await this.tween(delay, () => {})
    if (this.skipFlag) return
    const box = victim.getLocalBounds()
    const texture = this.app.renderer.generateTexture({ target: victim, resolution: 2 })
    const bits = shards().map((s) => {
      const points = s.points.map(([x, y]) => ({ x: box.x + x * box.width, y: box.y + y * box.height }))
      const cx = points.reduce((n, p) => n + p.x, 0) / points.length, cy = points.reduce((n, p) => n + p.y, 0) / points.length
      const bit = new Container()
      const picture = new Sprite(texture)
      picture.position.set(box.x - cx, box.y - cy)
      picture.width = box.width
      picture.height = box.height
      const cut = new Graphics().poly(points.map((p) => ({ x: p.x - cx, y: p.y - cy }))).fill(0xffffff)
      picture.mask = cut
      bit.addChild(picture, cut)
      bit.position.set(victim.x + cx, victim.y + cy)
      this.fxLayer.addChild(bit)
      return { bit, s, x: bit.x, y: bit.y, ox: cx - box.x - box.width / 2, oy: cy - box.y - box.height / 2 }
    })
    victim.visible = false
    await this.tween(ms, (p) => {
      const open = Math.min(1, p / (CRACK * 0.5)) * 0.09
      for (const b of bits) {
        const fall = easeIn(Math.max(0, Math.min(1, (p - CRACK - b.s.late) / (0.85 - CRACK - b.s.late))))
        b.bit.position.set(b.x + b.ox * open + b.s.dx * S * fall, b.y + b.oy * open + b.s.dy * S * fall)
        b.bit.rotation = b.s.spin * fall
        b.bit.alpha = p < 0.85 ? 1 : (1 - p) / 0.15
      }
    }, { ease: (p) => p })
  }

  private shake() {
    const sc = this.world.scale.x
    return this.tween(320, (p) => {
      const decay = 1 - p
      this.world.position.set(Math.sin(p * 38) * 8 * decay * sc, Math.cos(p * 31) * 6 * decay * sc)
    }, { ease: (p) => p })
  }

  private flash(color: number, alpha: number) {
    const g = new Graphics().rect(0, 0, W, W).fill(color)
    g.alpha = alpha
    g.eventMode = 'none'
    this.fxLayer.addChild(g)
    void this.tween(400, (p) => { g.alpha = alpha * (1 - p) }, { ease: (p) => p })
  }

  private burst(x: number, y: number, gore: GoreLevel) {
    const n = gore === 'full' ? 34 : 24
    const colors = gore === 'full' ? [0xb00010, 0xd8001a, 0x7a000b, 0xff2b3d] : [0xffd23f, 0x3bceac, 0xee4266, 0x6c8cff, 0xffffff]
    for (let i = 0; i < n; i++) {
      const g = new Graphics()
      const size = rnd(4, gore === 'full' ? 13 : 10)
      const col = colors[i % colors.length]!
      if (gore === 'full') g.circle(0, 0, size / 2).fill(col)
      else g.rect(-size / 2, -size / 2, size, size).fill(col)
      g.position.set(x, y)
      g.eventMode = 'none'
      this.fxLayer.addChild(g)
      const ang = rnd(0, Math.PI * 2)
      const speed = rnd(180, 620)
      this.particles.push({
        g, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed - 260, vr: rnd(-12, 12), life: 0, max: rnd(650, 1100),
      })
    }
  }

  /** Blood: bright when it lands, then eases down to a faint stain so the squares stay readable. */
  private stain(sq: Square) {
    if (this.decals.length >= 14) this.decals.shift()?.destroy()
    const c = this.center(sq)
    const g = new Graphics()
    g.circle(0, 0, rnd(26, 38)).fill({ color: 0x960010, alpha: 0.9 })
    for (let i = 0; i < 7; i++) {
      const a = rnd(0, Math.PI * 2), d = rnd(20, 44)
      g.circle(Math.cos(a) * d, Math.sin(a) * d, rnd(4, 11)).fill({ color: 0x8c000e, alpha: 0.85 })
    }
    g.position.set(c.x, c.y)
    g.rotation = rnd(0, Math.PI * 2)
    g.scale.set(rnd(0.9, 1.3))
    g.alpha = 0
    g.eventMode = 'none'
    this.decalLayer.addChild(g)
    this.decals.push(g)
    void this.tween(4500, (p) => {
      g.alpha = p < 0.08 ? 0.85 * (p / 0.08) : 0.85 + (0.14 - 0.85) * easeOut((p - 0.08) / 0.92)
    }, { delay: 120, ease: (p) => p, persistent: true })
  }

  clearDecals() {
    for (const g of this.decals) g.destroy()
    this.decals = []
  }

  // ================= test/debug hooks (no rAF needed) =================
  /** Advance animations by `ms` and render one frame. Lets tests run in a hidden tab. */
  debugAdvance(ms: number) {
    for (let t = 0; t < ms; t += 16) this.update(Math.min(16, ms - t))
    this.app.render()
  }

  async debugSnapshot(): Promise<string> {
    this.app.render()
    return this.app.renderer.extract.base64({ target: this.app.stage, format: 'jpg', quality: 0.7 })
  }
}
