// The opening titles, which play out the game in the order it goes: a pawn advances and takes a knight,
// and a beaten king sways on his feet until the winner walks over.
import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { carve } from '../cine/tabletop'
import { GAME_NAME, STUDIO_NAME } from '../config'
import type { Color, PieceType } from '../core/types'
import { wordmark } from '../ui/wordmark'
import { soundtrack } from './sound'

const LENGTH = 13.5 // seconds
/** The only words: who made it, then the game and its line. */
const CARDS: [from: number, to: number, kind: 'studio' | 'name', text: string, small: string][] = [
  [0.3, 3.1, 'studio', STUDIO_NAME, 'presents'],
  [9.4, LENGTH, 'name', GAME_NAME, 'Fierce battles, Fatal Finishes'],
]
const STEPS = [3.4, 4.1] // the pawn's two steps forward
const TAKE = 4.9 // then it takes the knight, diagonally, as pawns do
const HIT = TAKE + 0.55
const WALK = 7.2 // the white king sets off
const FALL = 8.9 // and the black one goes over
const smooth = (u: number) => { const c = Math.max(0, Math.min(1, u)); return c * c * (3 - 2 * c) }
const rand = (i: number, salt: number) => { const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return x - Math.floor(x) }

/** Camera keys: time, position, what it looks at. */
const KEYS: [number, [number, number, number], [number, number, number]][] = [
  [0, [-6.8, 1.6, 5.4], [-2.4, 0.5, 1]],
  [3.1, [-4.6, 2.3, 4.8], [-2.1, 0.3, 1.5]],
  [4.6, [-2.4, 2, 4.8], [-0.7, 0.3, 1.6]],
  [5.8, [2.4, 1.3, 5], [0.3, 0.35, 2.3]],
  [7.1, [2.9, 1.3, 3], [0.7, 0.75, 0]],
  [8.6, [0.9, 0.65, 3.6], [0.3, 0.7, 0]],
  [9.9, [0.5, 0.8, 3.5], [0.8, 0.4, 0]],
  [LENGTH, [0, 2.3, 7], [0, 0.6, 0]],
]

function world() {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x07030a)
  scene.fog = new THREE.Fog(0x07030a, 7, 17)

  // Polish: a true mirror below, the squares laid over it as dark glass.
  const mirror = new Reflector(new THREE.PlaneGeometry(8, 8), { textureWidth: 768, textureHeight: 768, color: 0x777777 })
  mirror.rotation.x = -Math.PI / 2
  scene.add(mirror)
  const square = new THREE.PlaneGeometry(1, 1)
  const glass = [0x8a6a52, 0x140b10].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.1, transparent: true, opacity: color === 0x140b10 ? 0.78 : 0.66 }))
  for (let file = 0; file < 8; file++) for (let rank = 0; rank < 8; rank++) {
    const tile = new THREE.Mesh(square, glass[(file + rank) % 2 ? 0 : 1])
    tile.rotation.x = -Math.PI / 2
    tile.position.set(file - 3.5, 0.002, rank - 3.5)
    tile.receiveShadow = true
    scene.add(tile)
  }
  const rim = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.16, 8.5), new THREE.MeshStandardMaterial({ color: 0x3a1a14, roughness: 0.4, metalness: 0.5 }))
  rim.position.y = -0.1
  mirror.position.y = 0.001
  scene.add(rim)

  const shapes = new Map<PieceType, THREE.BufferGeometry>()
  const wood: Record<Color, THREE.Material> = {
    w: new THREE.MeshStandardMaterial({ color: 0xf4e7cc, roughness: 0.28, metalness: 0.15 }),
    b: new THREE.MeshStandardMaterial({ color: 0x3a1620, roughness: 0.22, metalness: 0.55 }),
  }
  const back: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r']
  const stand = (type: PieceType, color: Color, x: number, z: number, scale = 1) => {
    const piece = carve(type, color, shapes, wood[color])
    piece.scale.setScalar(scale)
    piece.traverse((o) => { o.castShadow = true; o.receiveShadow = true })
    const holder = new THREE.Group() // moves; the piece inside it can rock or tip about its foot
    holder.position.set(x, 0, z)
    holder.add(piece)
    scene.add(holder)
    return { holder, piece }
  }
  for (const color of ['w', 'b'] as const) {
    const side = color === 'w' ? -1 : 1
    for (let i = 0; i < 8; i++) {
      // Left empty: the kings, the white pawn that moves, and the black knight it takes.
      if (i !== 4 && !(color === 'b' && i === 6)) stand(back[i]!, color, side * 3.5, i - 3.5)
      if (!(color === 'w' && i === 5)) stand('p', color, side * 2.5, i - 3.5)
    }
  }
  const pawn = stand('p', 'w', -2.5, 1.5, 1.15)
  const knight = stand('n', 'b', 0.5, 2.5, 1.15)
  const white = stand('k', 'w', -1.1, 0, 1.35), black = stand('k', 'b', 0.8, 0, 1.35)

  // What the knight breaks into.
  const chip = new THREE.TetrahedronGeometry(0.085)
  const shards = Array.from({ length: 46 }, (_, i) => {
    const m = new THREE.Mesh(chip, wood.b)
    m.castShadow = true
    m.visible = false
    m.scale.setScalar(0.45 + rand(i, 8) * 1.1)
    scene.add(m)
    return m
  })
  /** A hop from one square to another: the way a hand moves a piece. */
  const hop = (t: number, at: number, from: number, to: number) => { const u = smooth((t - at) / 0.55); return [from + (to - from) * u, Math.sin(Math.PI * u) * 0.4] as const }

  const sky = new THREE.HemisphereLight(0x5a4a80, 0x100608, 0)
  scene.add(sky)
  const lamp = (color: number) => {
    const s = new THREE.SpotLight(color, 0, 30, 0.42, 0.7, 1.2)
    s.castShadow = true
    s.shadow.mapSize.set(1024, 1024)
    s.shadow.bias = -0.0005
    scene.add(s, s.target)
    return s
  }
  const warm = lamp(0xffc27a), red = lamp(0xff2a3c)
  const moon = new THREE.DirectionalLight(0x6f8cff, 0.9); moon.position.set(-4, 3, -6); scene.add(moon)

  const COUNT = 320
  const motes = new THREE.BufferGeometry()
  motes.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3))
  const dust = new THREE.Points(motes, new THREE.PointsMaterial({ color: 0xffa860, size: 0.025, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }))
  dust.frustumCulled = false
  scene.add(dust)

  return {
    scene,
    at(t: number) {
      // The pawn's advance.
      let [x, y] = hop(t, STEPS[0]!, -2.5, -1.5)
      let z = 1.5
      if (t >= STEPS[1]!) [x, y] = hop(t, STEPS[1]!, -1.5, -0.5)
      if (t >= TAKE) { [x, y] = hop(t, TAKE, -0.5, 0.5); z = 1.5 + smooth((t - TAKE) / 0.55) }
      pawn.holder.position.set(x, y, z)
      knight.holder.visible = t < HIT
      shards.forEach((m, i) => {
        const age = t - HIT
        m.visible = age >= 0
        if (age < 0) return
        const vx = 0.3 + rand(i, 5) * 2, vy = 0.6 + rand(i, 6) * 2.4, vz = (rand(i, 7) - 0.45) * 2.4, from = 0.1 + rand(i, 9) * 0.6
        const lands = (vy + Math.sqrt(vy * vy + 14 * from)) / 7
        const a = Math.min(age * 0.8, lands) // a touch slow, so it can be seen
        m.position.set(0.5 + vx * a * 0.7, Math.max(0.035, from + vy * a - 3.5 * a * a), 2.5 + vz * a * 0.7)
        m.rotation.set(a * 11 * rand(i, 10), a * 9 * rand(i, 11), i)
      })

      // Beaten, not yet down: loose uneven circles on his own foot.
      const dazed = smooth((t - 6.1) / 0.9) * (1 - smooth((t - FALL + 0.5) / 0.5))
      black.piece.rotation.set((Math.cos(t * 2.1) * 0.13 + Math.sin(t * 4.3) * 0.04) * dazed, 0, (Math.sin(t * 2.6) * 0.15 + Math.sin(t * 3.9) * 0.05) * dazed)
      // The winner walks over in short steps, draws back and strikes.
      const walked = smooth((t - WALK) / 1.3)
      white.holder.position.set(-1.1 + 1.25 * walked, Math.abs(Math.sin(walked * Math.PI * 3)) * 0.09, 0)
      white.piece.rotation.z = 0.35 * smooth((t - FALL + 0.55) / 0.4) * (1 - smooth((t - FALL + 0.1) / 0.12)) - 0.55 * smooth((t - FALL + 0.1) / 0.1) * (1 - smooth((t - FALL - 0.4) / 0.6))
      // He tips about the far edge of his foot, gathering speed, and bounces once.
      const u = Math.max(0, (t - FALL) / 0.7)
      const bounce = u > 1 && u < 1.6 ? Math.sin(((u - 1) / 0.6) * Math.PI) * 0.09 : 0
      if (u > 0) {
        const tip = Math.min(1, u) ** 2.4 * (Math.PI / 2 - 0.16) - bounce, edge = 0.33 * 1.35
        black.piece.rotation.set(0, 0, -tip)
        black.piece.position.set(edge * (1 - Math.cos(tip)), edge * Math.sin(tip), 0)
      } else black.piece.position.set(0, 0, 0)

      // One lamp stays with whoever matters; the other hunts, then turns red on the beaten king.
      const toKings = smooth((t - 5.9) / 1.1)
      const up = smooth((t - 2.7) / 0.9) // the titles open in the dark
      warm.position.set(x * (1 - toKings) - 2 * toKings, 5.2, z + 2.6 - 0.6 * toKings)
      warm.target.position.set(x * (1 - toKings) - 0.3 * toKings, 0, z * (1 - toKings))
      red.position.set(3.2 - Math.sin(t * 0.45) * 2.5 * (1 - toKings), 5, -1.5 + Math.sin(t * 0.6) * 2 * (1 - toKings))
      red.target.position.set(-Math.sin(t * 0.8) * 2.6 * (1 - toKings) + 0.8 * toKings, 0, -Math.cos(t * 1.1) * 2 * (1 - toKings))
      warm.intensity = 80 * up * (1 - 0.45 * smooth((t - FALL) / 1))
      red.intensity = 60 * up * (1 + 1.7 * smooth((t - FALL + 0.3) / 0.5))
      moon.intensity = 0.9 * up
      sky.intensity = 0.6 * up

      const p = motes.getAttribute('position') as THREE.BufferAttribute
      for (let i = 0; i < COUNT; i++) p.setXYZ(i, (rand(i, 1) - 0.5) * 10 + Math.sin(t * 0.6 + i) * 0.15, (rand(i, 2) * 4 + t * 0.12 * (0.3 + rand(i, 3))) % 4, (rand(i, 4) - 0.5) * 9)
      p.needsUpdate = true
    },
    dispose() {
      mirror.dispose()
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return
        o.geometry.dispose()
        for (const m of [o.material].flat()) m.dispose()
      })
    },
  }
}

/** A Catmull-Rom path through the camera keys. */
function cameraAt(t: number, position: THREE.Vector3, look: THREE.Vector3) {
  let i = 0
  while (i < KEYS.length - 2 && t > KEYS[i + 1]![0]) i++
  const u = smooth((t - KEYS[i]![0]) / (KEYS[i + 1]![0] - KEYS[i]![0])) * 0.5 + 0.5 * Math.max(0, Math.min(1, (t - KEYS[i]![0]) / (KEYS[i + 1]![0] - KEYS[i]![0])))
  const pick = (which: 1 | 2, out: THREE.Vector3) => {
    const p = [i - 1, i, i + 1, i + 2].map((k) => KEYS[Math.max(0, Math.min(KEYS.length - 1, k))]![which])
    for (let axis = 0; axis < 3; axis++) {
      const [a, b, c, d] = p.map((v) => v[axis]!) as [number, number, number, number]
      out.setComponent(axis, 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u))
    }
  }
  pick(1, position); pick(2, look)
}

export function playIntro(root: HTMLElement, skip: AbortSignal, sound: boolean): Promise<void> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  root.prepend(renderer.domElement)
  const card = document.createElement('p')
  card.setAttribute('aria-live', 'polite')
  root.appendChild(card)

  const stage = world()
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60)
  const fit = () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false)
    camera.aspect = window.innerWidth / Math.max(1, window.innerHeight)
    camera.updateProjectionMatrix()
  }
  fit()
  window.addEventListener('resize', fit)

  return new Promise((done) => {
    let start: number | undefined, shown = -1, frame = 0
    const audio = sound ? soundtrack({ length: LENGTH, lands: [...STEPS, TAKE].map((t) => t + 0.55), hit: HIT, sway: 6.2, walk: WALK, fall: FALL, title: CARDS[1]![0] }) : undefined
    const elapsed = () => (start === undefined ? 0 : (performance.now() - start) / 1000)
    // Where audio is held back until a tap, say so; a tap anywhere but the buttons lets it in.
    const cue = Object.assign(document.createElement('span'), { className: 'intro-sound', textContent: 'Tap for sound', hidden: true })
    root.appendChild(cue)
    const unblock = () => { cue.hidden = true; void audio?.play(elapsed) }
    root.addEventListener('pointerdown', unblock)
    const position = new THREE.Vector3(), look = new THREE.Vector3()
    const draw = (t: number) => {
      stage.at(t)
      cameraAt(t, position, look)
      // Tall screens step back so both kings stay in the picture.
      position.sub(look).multiplyScalar(Math.max(1, Math.pow(1.3 / camera.aspect, 0.8))).add(look)
      camera.position.copy(position)
      const since = t - FALL - 0.75
      if (since > 0 && since < 0.35) camera.position.y += Math.sin(since * 70) * 0.06 * (1 - since / 0.35)
      camera.lookAt(look)
      renderer.render(stage.scene, camera)
      const i = CARDS.findIndex(([a, b]) => t >= a && t <= b)
      if (i !== shown) {
        shown = i
        card.className = ''
        card.textContent = ''
        const c = CARDS[i]
        if (c) {
          card.className = c[2]
          card.append(Object.assign(document.createElement('b'), c[2] === 'name' ? { innerHTML: wordmark() } : { textContent: c[3] }))
          card.append(Object.assign(document.createElement('i'), { textContent: c[4] }))
        }
      }
      const c = CARDS[i]
      card.style.opacity = c ? String(Math.min(smooth((t - c[0]) / 0.6), c[1] >= LENGTH ? 1 : smooth((c[1] - t) / 0.5))) : '0'
    }
    const finish = () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', fit)
      audio?.stop()
      root.removeEventListener('pointerdown', unblock)
      cue.remove()
      // The last picture stays behind the fade out.
      setTimeout(() => { stage.dispose(); renderer.dispose(); renderer.forceContextLoss() }, 600)
      done()
    }
    skip.addEventListener('abort', finish, { once: true })
    // Build every shader before the clock starts: a slow first frame must not eat the studio's card.
    renderer.compile(stage.scene, camera)
    draw(0)
    const tick = (now: number) => {
      if (start === undefined) {
        start = now
        void audio?.play(elapsed)
        setTimeout(() => { if (audio?.blocked) cue.hidden = false }, 500)
      }
      const t = (now - start) / 1000
      draw(Math.min(t, LENGTH))
      if (t >= LENGTH + 0.6) return finish()
      frame = requestAnimationFrame(tick)
    }
    // Dev-only: hold the opening at any moment to look at it.
    if (import.meta.env.DEV) (window as unknown as { __intro?: (t: number) => void }).__intro = (t) => { cancelAnimationFrame(frame); draw(t) }
    frame = requestAnimationFrame(tick)
  })
}
