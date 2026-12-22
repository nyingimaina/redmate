// The 2D characters: the 3D soldiers rendered into small sprites (once per look, poses on demand).
// Same ActorProvider contract as the paper-doll, so the presenter does not know the difference.
import { Container, Graphics, Sprite, Text, Texture } from 'pixi.js'
import * as THREE from 'three'
import { Human, loadHumans } from '../../cine/human'
import type { Actor, Appearance, Clip, Expression } from '../types'
import type { PixiActor, PixiActorProvider } from './paperdoll'

const W = 240, H = 195 // sprite pixels, covering 3.2 m x 2.6 m
const UNITS_PER_M = 46 // board units; a square is 100 wide
const FEET_Y = 40 // where the ground line sits within the square
const GROUND = 0.902 // and within the sprite
const FRAMES = { idle: 1, walk: 6, attack: 8, hurt: 4, mourn: 1 } as const
type Pose = keyof typeof FRAMES
const GLYPH = { p: '\u265F', n: '\u265E', b: '\u265D', r: '\u265C', q: '\u265B', k: '\u265A' } as const

type Kit = Awaited<ReturnType<typeof loadHumans>>

/** One offscreen 3D studio shared by every look. */
function studio() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setSize(W, H, false)
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight(0xdde4ff, 0x3a2418, 1.7))
  const key = new THREE.DirectionalLight(0xffe4c4, 1.9); key.position.set(2, 4, 5); scene.add(key)
  const rim = new THREE.DirectionalLight(0xff9a50, 1.6); rim.position.set(-2, 2, -4); scene.add(rim)
  const camera = new THREE.OrthographicCamera(-1.6, 1.6, 1.3, -1.3, 0.1, 20)
  camera.position.set(0, 1.6, 5)
  camera.lookAt(0, 1.05, 0)
  return { renderer, scene, camera }
}

class Look {
  private human: Human
  private frames = new Map<Pose, Texture[]>()

  constructor(kit: Kit, private look: Appearance, private set: ReturnType<typeof studio>) {
    this.human = new Human(kit, look, '')
    this.human.root.rotation.y = -0.55 // three-quarter view: faces the way it fights, but shows a face
  }

  get(pose: Pose): Texture[] {
    let out = this.frames.get(pose)
    if (!out) {
      const n = FRAMES[pose]
      this.set.scene.add(this.human.root)
      out = Array.from({ length: n }, (_, i) => this.shoot(pose, n > 1 ? i / (pose === 'walk' ? n : n - 1) : 0))
      this.set.scene.remove(this.human.root)
      this.frames.set(pose, out)
    }
    return out
  }

  private shoot(pose: Pose, u: number): Texture {
    const h = this.human
    if (pose === 'walk') h.walk(u * 0.43)
    else if (pose === 'attack') h.attack(u)
    else if (pose === 'hurt') h.die(u * 0.4, 0) // the stagger only; the board does the falling
    else if (pose === 'mourn') h.kneel(1)
    else h.cower(0) // the relaxed standing clip: taller and easier to read than a fighting crouch
    this.set.renderer.render(this.set.scene, this.set.camera)
    const gl = this.set.renderer.domElement
    const canvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c }
    // A rim in the opposite tone keeps dark soldiers visible on dark squares and light on light.
    const flat = canvas(), f = flat.getContext('2d')!
    f.drawImage(gl, 0, 0)
    f.globalCompositeOperation = 'source-in'
    f.fillStyle = this.look.side === 'w' ? '#24140f' : '#f1e4cc'
    f.fillRect(0, 0, W, H)
    const out = canvas(), g = out.getContext('2d')!
    for (const [x, y] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]] as const) g.drawImage(flat, x, y)
    g.drawImage(gl, 0, 0)
    return Texture.from(out)
  }
}

class SoldierActor implements PixiActor {
  readonly view = new Container()
  private body = new Sprite()
  private holder = new Container()
  private seed = Math.random() * 6

  constructor(private sprites: Look, look: Appearance) {
    this.body.anchor.set(0.5, GROUND)
    this.body.setSize(3.2 * UNITS_PER_M, 2.6 * UNITS_PER_M)
    this.holder.addChild(this.body)
    this.holder.y = FEET_Y
    const white = look.side === 'w'
    // The rank in chess notation: two body types cannot carry six ranks on their own.
    const badge = new Text({
      text: GLYPH[look.pieceType] + '\uFE0E',
      style: { fontFamily: '"Segoe UI Symbol","Noto Sans Symbols2",serif', fontSize: 34, fill: white ? 0xfff4e0 : 0x1a1013, stroke: { color: white ? 0x2a1b17 : 0xf1e4cc, width: 5, join: 'round' } },
    })
    badge.anchor.set(0.5)
    badge.position.set(-34, 32)
    this.view.addChild(new Graphics().ellipse(0, FEET_Y + 1, 24, 6).fill({ color: 0x000000, alpha: 0.32 }), this.holder, badge)
    this.face(white ? 1 : -1)
    this.show('idle', 0)
  }

  private show(pose: Pose, p: number) {
    const frames = this.sprites.get(pose)
    this.body.texture = frames[Math.max(0, Math.min(frames.length - 1, Math.round(p * (frames.length - 1))))]!
    this.body.setSize(3.2 * UNITS_PER_M, 2.6 * UNITS_PER_M)
  }

  face(dir: number) {
    if (dir) this.holder.scale.x = dir > 0 ? 1 : -1
  }
  idle(t: number) {
    this.show('idle', 0)
    this.holder.scale.y = 1 + 0.012 * Math.sin(t / 560 + this.seed) // breathing
    this.holder.y = FEET_Y
  }
  walk(phase: number) {
    const frames = this.sprites.get('walk')
    this.body.texture = frames[Math.floor((((phase / (Math.PI * 2)) % 1) + 1) % 1 * frames.length)]!
    this.holder.y = FEET_Y - Math.abs(Math.sin(phase)) * 3
  }
  play(clip: Clip, p: number, weight = 1) {
    this.holder.y = FEET_Y
    if (clip.kind === 'attack') this.show('attack', p * weight)
    else if (clip.kind === 'death') this.show('hurt', p)
    else if (clip.kind === 'mourn') this.show(weight > 0.5 ? 'mourn' : 'idle', 0)
    else { this.show('idle', 0); this.holder.y = FEET_Y - Math.abs(Math.sin(p * Math.PI * 2)) * 12 * weight } // cheer
  }
  expression(_e: Expression) {}
  dispose() {
    this.view.destroy({ children: true })
  }
}

let cache: { kit: Kit; set: ReturnType<typeof studio>; looks: Map<string, Look> } | undefined

export async function createSoldierProvider(): Promise<PixiActorProvider> {
  if (!cache) cache = { kit: await loadHumans(), set: studio(), looks: new Map() }
  const c = cache
  return {
    name: 'soldiers',
    create(look: Appearance): PixiActor & Actor {
      const key = [look.gender, look.side, look.weapon, look.pieceType].join()
      let sprites = c.looks.get(key)
      if (!sprites) c.looks.set(key, (sprites = new Look(c.kit, look, c.set)))
      return new SoldierActor(sprites, look)
    },
  }
}
