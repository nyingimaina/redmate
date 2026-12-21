// Pixi paper-doll provider: a code-drawn, jointed character posed by the shared clip data.
// Swap this file for a sprite-sheet or Spine provider and nothing else changes; a 3D provider
// maps the same joints onto bones. Readability rules this file is built around:
//   * SIDE   = uniform colour (ivory+gold vs charcoal+crimson). Loudest thing on the figure.
//   * PIECE  = silhouette: size, body width, robe vs trousers, cape, headgear.
//   * Outlines are a darker shade of each part (never flat black), so faces stay legible on every skin tone.
import { Container, Graphics } from 'pixi.js'
import { mix, shade, TEAM } from '../appearance'
import { REST, sampleClip } from '../clips'
import type { Actor, ActorProvider, Appearance, Clip, Expression, JointValues } from '../types'

export interface PixiActor extends Actor {
  readonly view: Container
}
export type PixiActorProvider = ActorProvider<PixiActor>

const GOLD = 0xe0b43c
const BASE_Y = 8 // lowers the figure so tall headgear on the back rank is not clipped by the board edge
const BODY_W = { p: 0.9, n: 1.0, b: 1.0, r: 1.3, q: 0.95, k: 1.22 } as const

class PaperDoll implements PixiActor {
  readonly view = new Container()
  private body = new Container()
  private torso = new Container()
  private head = new Container()
  private faceG = new Graphics()
  private armF: Container
  private armB: Container
  private legF: Container
  private legB: Container
  private seed: number
  private expr: Expression = 'calm'
  private lineT: number // outline colour for the uniform
  private skinLine: number

  constructor(private look: Appearance) {
    this.seed = (look.characterId ?? look.pieceType).length * 1.7 + (look.accent % 997) / 100
    const t = look.pieceType
    const team = TEAM[look.side]
    const bw = BODY_W[t]
    const robe = t === 'b' || t === 'q'
    // Black uniforms get a light rim so the silhouette pops off dark squares; white ones a dark one.
    this.lineT = look.side === 'w' ? shade(team.outfit, 0.42) : 0x9c8a94
    this.skinLine = shade(look.skin, 0.5)

    this.view.addChild(new Graphics().ellipse(0, 41, 26 * (bw > 1.1 ? 1.15 : 1), 7).fill({ color: 0x000000, alpha: 0.3 }), this.body)
    this.body.scale.set(0.84 * look.scale)
    this.body.y = BASE_Y

    // ----- legs (hidden under a robe, feet still show) -----
    const leg = (x: number) => {
      const c = new Container()
      c.position.set(x * bw, 14)
      const g = new Graphics()
      const trousers = look.side === 'w' ? 0xb9a98c : 0x3a2f35
      g.roundRect(-4.8, -2, 9.6, 27, 4).fill(robe ? team.outfit : trousers).stroke({ width: 1.4, color: this.lineT })
      g.roundRect(-6.5, 20, 14, 7.5, 3.5).fill(look.side === 'w' ? 0x6b4a2b : 0x1b1215).stroke({ width: 1.4, color: this.lineT })
      c.addChild(g)
      return c
    }
    this.legB = leg(-7)
    this.legF = leg(7)

    // ----- torso (pivot at the hip) -----
    this.torso.position.set(0, 14)
    const back = new Graphics() // cape / robe, behind everything on the torso
    if (t === 'n' || t === 'k' || t === 'q') {
      const w = t === 'k' ? 26 : 22
      back.moveTo(-15 * bw, -31).lineTo(15 * bw, -31).lineTo(w * bw, 26).lineTo(-w * bw, 26).closePath().fill(t === 'k' ? team.trim : team.cape).stroke({ width: 1.6, color: this.lineT })
      back.moveTo(-w * bw + 1, 22).lineTo(w * bw - 1, 22).stroke({ width: 4, color: GOLD })
    }
    if (robe) {
      const skirt = new Graphics()
      skirt.moveTo(-15 * bw, -4).lineTo(15 * bw, -4).lineTo(23, 24).lineTo(-23, 24).closePath().fill(team.outfit).stroke({ width: 1.6, color: this.lineT })
      skirt.moveTo(-21, 21).lineTo(21, 21).stroke({ width: 3.5, color: team.trim })
      this.torso.addChild(back, skirt)
    } else this.torso.addChild(back)

    const tg = new Graphics()
    tg.roundRect(-15 * bw, -34, 30 * bw, 37, 9).fill(team.outfit).stroke({ width: 1.8, color: this.lineT })
    // Tabard stripe + chevron in the team accent: the unmistakable side marker.
    tg.rect(-5, -34, 10, 36).fill(team.trim)
    tg.moveTo(-9 * bw, -28).lineTo(0, -20).lineTo(9 * bw, -28).lineTo(9 * bw, -23).lineTo(0, -15).lineTo(-9 * bw, -23).closePath().fill(look.side === 'w' ? 0xfff3c6 : 0xff6b7e)
    tg.rect(-15 * bw, -4, 30 * bw, 5).fill(look.accent) // sash: the only place culture colour appears
    if (t === 'r') {
      // Heavy plate over the chest + pauldrons: the rook reads as the armoured one.
      tg.roundRect(-15 * bw, -34, 30 * bw, 22, 6).fill({ color: team.metal, alpha: 0.9 }).stroke({ width: 1.5, color: this.lineT })
      for (const s of [-1, 1]) tg.circle(s * 17 * bw, -29, 8).fill(team.metal).stroke({ width: 1.5, color: this.lineT })
    }
    if (t === 'k') {
      // Ermine mantle collar: white fur with spots, plus pauldrons.
      tg.roundRect(-20 * bw, -37, 40 * bw, 13, 6).fill(0xf6f1e6).stroke({ width: 1.5, color: this.lineT })
      for (let i = -3; i <= 3; i++) tg.circle(i * 5.4 * bw, -30 + (i % 2 ? 1.5 : -1), 1.3).fill(0x222222)
    }
    this.armB = this.makeArm(bw, true)
    this.armF = this.makeArm(bw, false)
    this.armB.position.set(-16 * bw, -27)
    this.armF.position.set(16 * bw, -27)
    this.armF.addChild(this.makeWeapon())

    // ----- head -----
    this.head.position.set(0, -42)
    const hg = new Graphics()
    this.drawHair(hg, 'back')
    hg.circle(0, 0, 15.5).fill(look.skin).stroke({ width: 1.8, color: this.skinLine })
    hg.ellipse(-5, -6, 6, 3.6).fill({ color: mix(look.skin, 0xffffff, 0.3), alpha: 0.55 }) // forehead highlight
    this.drawHair(hg, 'front')
    this.head.addChild(hg, this.faceG, this.makeHeadgear())

    this.torso.addChild(this.armB, tg, this.head, this.armF)
    this.body.addChild(this.legB, this.legF, this.torso)
    this.drawFace()
    this.apply(REST)
  }

  private makeArm(bw: number, isBack: boolean) {
    const { look } = this
    const c = new Container()
    const len = 24
    const g = new Graphics()
    const sleeve = look.pieceType === 'r' ? TEAM[look.side].metal : TEAM[look.side].outfit
    g.roundRect(-4.6, -3, 9.2, len - 6, 4.6).fill(sleeve).stroke({ width: 1.5, color: this.lineT })
    g.roundRect(-4.2, len - 10, 8.4, 5, 2).fill(look.side === 'w' ? look.trim : look.trim) // cuff in team trim
    g.circle(0, len, 5.6).fill(look.skin).stroke({ width: 1.4, color: this.skinLine })
    void bw; void isBack
    c.addChild(g)
    return c
  }

  private makeWeapon() {
    const { look } = this
    const g = new Graphics()
    const steel = 0xe3e8ef
    const wood = 0x70492a
    const line = 0x2a1b17
    switch (look.weapon) {
      case 'blade':
        g.rect(-2.2, 0, 4.4, 9).fill(wood).stroke({ width: 1, color: line })
        g.roundRect(-8, 8, 16, 3.6, 1.6).fill(GOLD).stroke({ width: 1, color: line })
        g.moveTo(-3.6, 11.6).lineTo(3.6, 11.6).lineTo(3.6, 48).lineTo(0, 55).lineTo(-3.6, 48).closePath().fill(steel).stroke({ width: 1.2, color: line })
        g.moveTo(0, 13).lineTo(0, 46).stroke({ width: 1, color: 0xaab4c0 })
        break
      case 'blunt':
        g.rect(-2.4, 0, 4.8, 36).fill(wood).stroke({ width: 1, color: line })
        g.roundRect(-10, 32, 20, 18, 3).fill(0x636b76).stroke({ width: 1.5, color: line })
        g.rect(-10, 38, 20, 3).fill(0x4a5059)
        break
      case 'polearm':
        g.rect(-2, -14, 4, 74).fill(wood).stroke({ width: 1, color: line })
        g.moveTo(-6, 60).lineTo(6, 60).lineTo(0, 82).closePath().fill(steel).stroke({ width: 1.2, color: line })
        g.rect(-3, 56, 6, 5).fill(look.trim)
        break
      case 'ranged':
        g.arc(-4, 22, 27, -1.15, 1.15).stroke({ width: 4, color: wood })
        g.moveTo(-4 + Math.cos(-1.15) * 27, 22 + Math.sin(-1.15) * 27).lineTo(-4 + Math.cos(1.15) * 27, 22 + Math.sin(1.15) * 27).stroke({ width: 1, color: 0xece4cf })
        break
      case 'unarmed':
        break
    }
    g.position.set(0, 24)
    g.rotation = -0.85 * Math.PI // pointing up and outward at rest
    return g
  }

  private makeHeadgear() {
    const { look } = this
    const team = TEAM[look.side]
    const g = new Graphics()
    const line = this.lineT
    switch (look.pieceType) {
      case 'p': // soft cap in the team colour
        g.moveTo(-15, -4).quadraticCurveTo(-14, -22, 0, -22).quadraticCurveTo(14, -22, 15, -4).quadraticCurveTo(0, -9, -15, -4).closePath().fill(team.trim).stroke({ width: 1.5, color: line })
        g.circle(0, -23, 3).fill(team.outfit).stroke({ width: 1, color: line })
        break
      case 'n': // steel helm, tall plume in the team colour, visor slit
        g.moveTo(-16, 2).lineTo(-16, -10).quadraticCurveTo(-16, -24, 0, -24).quadraticCurveTo(16, -24, 16, -10).lineTo(16, 2).lineTo(10, -2).lineTo(-10, -2).closePath().fill(0xa9b2bd).stroke({ width: 1.6, color: shade(0xa9b2bd, 0.45) })
        g.roundRect(-11, -9, 22, 4, 2).fill(0x1d1a1c)
        g.moveTo(0, -24).quadraticCurveTo(-6, -38, 12, -38).quadraticCurveTo(4, -32, 7, -24).closePath().fill(team.trim).stroke({ width: 1.3, color: line })
        break
      case 'b': // tall mitre with a cross
        g.moveTo(-13, -8).lineTo(0, -38).lineTo(13, -8).closePath().fill(team.outfit).stroke({ width: 1.6, color: line })
        g.moveTo(-13, -8).lineTo(13, -8).lineTo(11, -13).lineTo(-11, -13).closePath().fill(team.trim)
        g.rect(-1.8, -33, 3.6, 15).fill(GOLD)
        g.rect(-6, -28, 12, 3.6).fill(GOLD)
        break
      case 'r': // heavy great-helm with battlements
        g.rect(-15, -24, 30, 22).fill(0x8d949e).stroke({ width: 1.6, color: shade(0x8d949e, 0.45) })
        for (const x of [-15, -5, 5]) g.rect(x, -31, 10, 8).fill(0x8d949e).stroke({ width: 1.4, color: shade(0x8d949e, 0.45) })
        g.roundRect(-11, -11, 22, 4, 2).fill(0x1d1a1c)
        break
      case 'q': // tall crown, jewels
        g.moveTo(-15, -8).lineTo(-15, -29).lineTo(-7, -18).lineTo(0, -35).lineTo(7, -18).lineTo(15, -29).lineTo(15, -8).closePath().fill(GOLD).stroke({ width: 1.6, color: shade(GOLD, 0.5) })
        g.circle(0, -13, 3).fill(team.trim)
        for (const x of [-15, 0, 15]) g.circle(x, x === 0 ? -35 : -29, 2.4).fill(0xffffff)
        break
      case 'k': // grand crown with orb and cross
        g.moveTo(-15, -8).lineTo(-15, -26).lineTo(-7, -17).lineTo(0, -28).lineTo(7, -17).lineTo(15, -26).lineTo(15, -8).closePath().fill(GOLD).stroke({ width: 1.6, color: shade(GOLD, 0.5) })
        g.rect(-2, -39, 4, 14).fill(GOLD).stroke({ width: 1, color: shade(GOLD, 0.5) })
        g.rect(-6.5, -36, 13, 4).fill(GOLD).stroke({ width: 1, color: shade(GOLD, 0.5) })
        g.circle(0, -13, 3.2).fill(team.trim)
        break
    }
    return g
  }

  private drawHair(g: Graphics, layer: 'back' | 'front') {
    const { hair } = this.look
    const line = shade(hair, 0.45)
    const hi = mix(hair, 0xffffff, 0.22)
    const s = this.look.hairStyle
    if (layer === 'back') {
      if (s === 'afro') {
        // scalloped puff
        for (let i = 0; i < 11; i++) {
          const a = (i / 11) * Math.PI * 2
          g.circle(Math.cos(a) * 17, -3 + Math.sin(a) * 17, 7).fill(hair).stroke({ width: 1.2, color: line })
        }
        g.circle(0, -3, 19).fill(hair)
      }
      if (s === 'long') g.roundRect(-17, -8, 34, 36, 11).fill(hair).stroke({ width: 1.4, color: line })
      if (s === 'bun') g.circle(0, -20, 8).fill(hair).stroke({ width: 1.4, color: line })
      return
    }
    if (s === 'shaved') { g.arc(0, 0, 15.5, Math.PI * 1.08, Math.PI * 1.92).stroke({ width: 3, color: hair }); return }
    g.moveTo(-15.5, -1).arc(0, 0, 15.5, Math.PI, 0).lineTo(15.5, -1).quadraticCurveTo(0, -10, -15.5, -1).closePath().fill(hair).stroke({ width: 1.2, color: line })
    g.ellipse(-4, -11, 6, 2.2).fill({ color: hi, alpha: 0.5 })
    if (s === 'locs' || s === 'braids') {
      for (const x of [-15, -11, -7, 7, 11, 15]) {
        const len = s === 'braids' ? 24 : 18
        g.roundRect(x - 1.8, -2, 3.6, len, 1.8).fill(hair).stroke({ width: 1, color: line })
        if (s === 'braids') g.circle(x, len - 3, 1.9).fill(this.look.trim)
      }
    }
  }

  private drawFace() {
    const f = this.faceG
    f.clear()
    const { skin } = this.look
    const e = this.expr
    const ey = -0.5
    const lip = mix(skin, 0x9a2f3c, 0.5)
    const brow = shade(this.look.hair, 0.8)
    if (e === 'dead') {
      for (const x of [-6, 6]) f.moveTo(x - 3, ey - 3).lineTo(x + 3, ey + 3).moveTo(x + 3, ey - 3).lineTo(x - 3, ey + 3)
      f.stroke({ width: 2, color: 0x1b1210 })
      f.ellipse(0, 8.5, 3.4, 1.8).fill(shade(skin, 0.4))
      return
    }
    if (e === 'joy') {
      for (const x of [-6, 6]) f.moveTo(x - 3.4, ey + 1.5).quadraticCurveTo(x, ey - 4, x + 3.4, ey + 1.5).stroke({ width: 2.2, color: 0x1b1210 }) // happy ^ ^ eyes
      f.moveTo(-5.5, 6).quadraticCurveTo(0, 15, 5.5, 6).closePath().fill(0x7a1f2a).stroke({ width: 1.2, color: shade(lip, 0.55) }) // big open grin
      f.ellipse(0, 9.5, 2.6, 1.6).fill(0xe0788a)
      return
    }
    if (e === 'grief') {
      for (const x of [-6, 6]) f.moveTo(x - 3.4, ey - 0.5).quadraticCurveTo(x, ey + 3.4, x + 3.4, ey - 0.5).stroke({ width: 2, color: 0x1b1210 }) // eyes squeezed shut
      for (const x of [-7.5, 7.5]) f.ellipse(x, ey + 7, 1.3, 2.4).fill({ color: 0x8fd0ff, alpha: 0.9 }) // tears
      f.moveTo(-4.5, 10).quadraticCurveTo(0, 5.5, 4.5, 10).stroke({ width: 2.2, color: lip })
      f.moveTo(-10.5, ey - 4).lineTo(-3, ey - 7).moveTo(10.5, ey - 4).lineTo(3, ey - 7).stroke({ width: 1.8, color: brow })
      return
    }
    const ry = e === 'shock' ? 4.6 : 3.8
    for (const x of [-6, 6]) {
      f.ellipse(x, ey, 3.4, ry).fill(0xffffff).stroke({ width: 1, color: this.skinLine })
      f.circle(x + (e === 'fierce' ? 0 : 0.4), ey + 0.4, 2.1).fill(0x2a1a12)
      f.circle(x + 0.8, ey - 0.8, 0.8).fill(0xffffff)
    }
    f.moveTo(-0.8, 3.2).quadraticCurveTo(0, 4.4, 1.2, 3.4).stroke({ width: 1.2, color: shade(skin, 0.68) }) // nose
    if (e === 'fierce') {
      f.moveTo(-10.5, ey - 6.5).lineTo(-2.5, ey - 3).moveTo(10.5, ey - 6.5).lineTo(2.5, ey - 3).stroke({ width: 2.2, color: brow })
      f.roundRect(-4.5, 7.5, 9, 3.4, 1.6).fill(lip).stroke({ width: 1, color: shade(lip, 0.55) })
    } else if (e === 'shock') {
      f.moveTo(-10, ey - 8).quadraticCurveTo(-6, ey - 10, -2.5, ey - 8).moveTo(10, ey - 8).quadraticCurveTo(6, ey - 10, 2.5, ey - 8).stroke({ width: 2, color: brow })
      f.ellipse(0, 9, 3.4, 4.4).fill(shade(skin, 0.38)).stroke({ width: 1, color: lip })
    } else {
      f.moveTo(-10, ey - 6.5).quadraticCurveTo(-6, ey - 8, -2.5, ey - 6.5).moveTo(10, ey - 6.5).quadraticCurveTo(6, ey - 8, 2.5, ey - 6.5).stroke({ width: 1.8, color: brow })
      f.moveTo(-4, 8).quadraticCurveTo(0, 11.2, 4, 8).stroke({ width: 2.2, color: lip })
    }
  }

  expression(e: Expression) {
    if (e === this.expr) return
    this.expr = e
    this.drawFace()
  }

  face(dir: number) {
    if (dir) this.view.scale.x = dir > 0 ? 1 : -1
  }

  /** Apply joint deltas. Rotation signs map the shared convention onto Pixi (y down, clockwise +). */
  private apply(j: JointValues) {
    this.armF.rotation = -(0.15 + j.armF)
    this.armB.rotation = 0.15 + j.armB
    this.legF.rotation = -j.legF
    this.legB.rotation = j.legB
    this.torso.rotation = j.torso
    this.head.rotation = j.head
    this.body.y = BASE_Y - j.hop
  }

  idle(t: number) {
    const s = Math.sin(t / 620 + this.seed)
    const c = Math.cos(t / 910 + this.seed * 1.3)
    this.apply({ torso: 0.015 * c, head: 0.03 * s, armF: 0.05 * s, armB: -0.05 * s, legF: 0, legB: 0, hop: 0.6 * (s + 1) / 2 })
  }

  walk(phase: number) {
    const s = Math.sin(phase)
    this.apply({ torso: 0.06 * s, head: -0.04 * s, armF: 0.1 + 0.5 * s, armB: 0.1 - 0.5 * s, legF: 0.55 * s, legB: -0.55 * s, hop: Math.abs(s) * 3.5 })
  }

  play(clip: Clip, p: number, weight = 1) {
    const j = sampleClip(clip, p)
    if (weight < 1) for (const k of Object.keys(j) as (keyof JointValues)[]) j[k] *= weight
    this.apply(j)
  }

  dispose() {
    this.view.destroy({ children: true })
  }
}

export class PaperDollProvider implements PixiActorProvider {
  readonly name = 'paper-doll'
  create(look: Appearance): PixiActor {
    return new PaperDoll(look)
  }
}
