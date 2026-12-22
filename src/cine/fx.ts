// What the finishing weapons throw and conjure: projectiles, streams, arcs, the void and the pit.
// Everything is a pure function of scene time, so freezing, scrubbing and replay are exact.
import * as THREE from 'three'
import { buildArm } from './arsenal'
import type { FinisherDef } from './finishers'

export interface FxFrame {
  w: number
  /** Scene time the weapon is used and the moment it arrives. */
  fire: number
  hit: number
  muzzle: THREE.Vector3
  target: THREE.Vector3
  /** Where that spot on the body is now, for whatever stays stuck in it. */
  stuck: THREE.Vector3
  /** +1 / -1: the way the shot travels along x. */
  dir: number
}

const rand = (i: number, salt: number) => { const x = Math.sin(i * 91.7 + salt * 47.3) * 43758.5453; return x - Math.floor(x) }
const clamp = (v: number) => Math.max(0, Math.min(1, v))
const glow = (color: number, opacity = 0.9) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false })

export class FinisherFx {
  readonly group = new THREE.Group()
  private update: ((f: FxFrame) => void)[] = []

  constructor(def: FinisherDef) {
    if (def.shot) this.shot(def)
    if (def.effect === 'burst') this.fireball()
    if (def.effect === 'void') this.blackHole()
    if (def.effect === 'sink') this.pit()
    if (def.effect === 'slam') this.halo()
  }

  draw(f: FxFrame) { for (const u of this.update) u(f) }

  private add<T extends THREE.Object3D>(o: T) { this.group.add(o); o.visible = false; return o }

  /** Lots of small bright things streaming from the muzzle to the target. */
  private stream(color: number, count: number, size: number, spread: number, lasts: number) {
    const mesh = this.add(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(size, 0), glow(color, 0.75), count))
    mesh.frustumCulled = false
    const d = new THREE.Object3D()
    this.update.push(({ w, fire, muzzle, target }) => {
      const age = w - fire
      mesh.visible = age > 0 && age < lasts
      if (!mesh.visible) return
      for (let i = 0; i < count; i++) {
        const u = ((age / 380 + rand(i, 1)) % 1) * clamp(age / 260 + 0.25)
        d.position.lerpVectors(muzzle, target, u * 1.08)
        d.position.x += (rand(i, 2) - 0.5) * spread * u; d.position.y += (rand(i, 3) - 0.4) * spread * u; d.position.z += (rand(i, 4) - 0.5) * spread * u
        d.scale.setScalar((0.4 + u * 2.2) * (1 - clamp((age - lasts + 300) / 300)))
        d.updateMatrix(); mesh.setMatrixAt(i, d.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    })
  }

  /** Jagged bolts that jump to a new shape every few frames. */
  private arcs(color: number, lasts: number) {
    const N = 14, BOLTS = 5
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BOLTS * N * 6), 3))
    const lines = this.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, blending: THREE.AdditiveBlending, transparent: true })))
    lines.frustumCulled = false
    const p = geo.getAttribute('position') as THREE.BufferAttribute
    const a = new THREE.Vector3(), b = new THREE.Vector3()
    this.update.push(({ w, fire, muzzle, target }) => {
      lines.visible = w > fire && w < fire + lasts
      if (!lines.visible) return
      const step = Math.floor(w / 45)
      let n = 0
      for (let k = 0; k < BOLTS; k++) {
        a.copy(muzzle)
        for (let i = 1; i <= N; i++) {
          b.lerpVectors(muzzle, target, i / N)
          const wild = Math.sin((i / N) * Math.PI) * 0.32 + (i === N ? 0.2 : 0)
          b.x += (rand(step + i, k) - 0.5) * wild; b.y += (rand(step + i, k + 9) - 0.5) * wild * 1.6; b.z += (rand(step + i, k + 17) - 0.5) * wild
          p.setXYZ(n++, a.x, a.y, a.z); p.setXYZ(n++, b.x, b.y, b.z)
          a.copy(b)
        }
      }
      p.needsUpdate = true
    })
  }

  private beam(color: number, radius: number, lasts: number) {
    const mesh = this.add(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 10, 1, true), glow(color, 0.8)))
    const up = new THREE.Vector3(0, 1, 0), along = new THREE.Vector3()
    this.update.push(({ w, fire, muzzle, target }) => {
      mesh.visible = w > fire && w < fire + lasts
      if (!mesh.visible) return
      along.subVectors(target, muzzle)
      mesh.position.copy(muzzle).addScaledVector(along, 0.5)
      mesh.scale.set(1 + 0.3 * Math.sin(w / 30), along.length(), 1 + 0.3 * Math.sin(w / 30))
      mesh.quaternion.setFromUnitVectors(up, along.normalize())
    })
  }

  private shot(def: FinisherDef) {
    if (def.shot === 'flame') { this.stream(0xff7a10, 130, 0.035, 0.7, 1500); this.stream(0xffe070, 60, 0.025, 0.35, 1500); return }
    if (def.shot === 'ray') { this.beam(0x50ff70, 0.035, 900); this.beam(0xe8ffe8, 0.012, 900); this.stream(0x50ff70, 50, 0.018, 0.9, 1400); return }
    if (def.shot === 'frost') { this.beam(0x8fe4ff, 0.02, 800); this.stream(0xdff8ff, 110, 0.022, 0.55, 900); return }
    if (def.shot === 'lightning') { this.arcs(0xbfe8ff, 1500); this.arcs(0x6090ff, 1500); return }

    // Solid things that fly: they arrive just after the killing moment, so the freeze catches them in the air.
    const count = def.shot === 'pellets' ? 14 : def.shot === 'arrows' ? 3 : 1
    for (let i = 0; i < count; i++) {
      const proj = this.add(this.projectile(def))
      const gap = def.shot === 'arrows' ? (i - 1) * 90 : 0
      const off = new THREE.Vector3(0, (rand(i, 7) - 0.5) * (count > 1 ? 0.34 : 0), (rand(i, 8) - 0.5) * (count > 1 ? 0.3 : 0))
      const from = new THREE.Vector3(), to = new THREE.Vector3()
      this.update.push(({ w, fire, hit, muzzle, target, stuck, dir }) => {
        const u = (w - fire - gap) / (hit - fire)
        // Pellets and the rocket are spent on arrival; blades and shafts stay in.
        const spent = def.shot === 'pellets' || def.shot === 'rocket' || def.shot === 'bullet' || (def.effect === 'head')
        proj.visible = u > 0 && (u <= 1 || !spent || (def.shot === 'weapon' && w < hit + 420))
        if (!proj.visible) return
        from.copy(muzzle); to.copy(target).add(off)
        if (def.shot === 'chain') { // out to the loser, then hauled back with the arm
          const back = clamp((w - hit - 60) / 420)
          proj.position.lerpVectors(from, to, clamp(u) * (1 - back))
          proj.rotation.set(0, dir > 0 ? 0 : Math.PI, 0)
          return
        }
        proj.position.lerpVectors(from, to, def.shot === 'weapon' && def.effect === 'head' ? u : clamp(u))
        if (u > 1 && !spent) proj.position.copy(stuck).add(off)
        proj.rotation.set(0, dir > 0 ? 0 : Math.PI, def.shot === 'weapon' ? -Math.min(u, def.effect === 'head' ? 9 : 1) * Math.PI * 4 : 0)
        if (def.shot === 'rocket') this.group.userData.rocket = proj.position
      })
    }
    if (def.shot === 'chain') {
      const chain = this.add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), new THREE.MeshLambertMaterial({ color: 0x8a8f99 })))
      const hook = this.group.children[0]!
      const up = new THREE.Vector3(0, 1, 0), along = new THREE.Vector3()
      this.update.push(({ w, fire, hit, muzzle }) => {
        chain.visible = w > fire && w < hit + 480
        if (!chain.visible) return
        along.subVectors(hook.position, muzzle)
        chain.position.copy(muzzle).addScaledVector(along, 0.5)
        chain.scale.y = Math.max(0.001, along.length())
        chain.quaternion.setFromUnitVectors(up, along.normalize())
      })
    }
    if (def.voice === 'gun') { // muzzle flash
      const flash = this.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), glow(0xffd060)))
      this.update.push(({ w, fire, muzzle }) => { flash.visible = w >= fire && w < fire + 90; flash.position.copy(muzzle) })
    }
  }

  private projectile(def: FinisherDef): THREE.Object3D {
    if (def.shot === 'weapon' || def.shot === 'chain') {
      // Thrown gear is the weapon itself, centred so it spins about its middle.
      const { group, reach } = buildArm(def.weapon!)
      const holder = new THREE.Group()
      group.position.x = -reach * 0.65
      holder.add(group)
      return holder
    }
    const g = new THREE.Group()
    const add = (geo: THREE.BufferGeometry, material: THREE.Material, x: number, turn = -Math.PI / 2) => { const m = new THREE.Mesh(geo, material); m.position.x = x; m.rotation.z = turn; g.add(m) }
    if (def.shot === 'bullet' || def.shot === 'pellets') {
      add(new THREE.SphereGeometry(0.024, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe9b0 }), 0)
      add(new THREE.CylinderGeometry(0.002, 0.018, 0.34, 6), glow(0xffb040, 0.6), -0.19)
    } else if (def.shot === 'rocket') {
      add(new THREE.CylinderGeometry(0.05, 0.05, 0.26, 10), new THREE.MeshLambertMaterial({ color: 0x55603a }), -0.16)
      add(new THREE.ConeGeometry(0.06, 0.14, 10), new THREE.MeshLambertMaterial({ color: 0xa4101a }), 0.02)
      add(new THREE.ConeGeometry(0.055, 0.32, 8), glow(0xff8a20), -0.45, Math.PI / 2)
    } else {
      add(new THREE.CylinderGeometry(0.011, 0.011, 0.5, 6), new THREE.MeshLambertMaterial({ color: 0xe4dcc4 }), -0.2)
      add(new THREE.ConeGeometry(0.03, 0.09, 6), new THREE.MeshLambertMaterial({ color: 0xcfd4dc }), 0.08)
      add(new THREE.ConeGeometry(0.045, 0.12, 4), new THREE.MeshLambertMaterial({ color: 0xa4101a }), -0.42)
    }
    return g
  }

  private fireball() {
    const parts = [0xff5a10, 0xffb030, 0xfff0c0].map((c) => this.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), glow(c))))
    this.update.push(({ w, hit, target }) => {
      const u = (w - hit) / 520
      parts.forEach((m, i) => {
        m.visible = u >= 0 && u < 1
        m.position.copy(target)
        m.scale.setScalar((0.25 + u * (1.3 - i * 0.33)) * (i === 2 ? 0.8 : 1))
        ;(m.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - clamp(u))
        m.rotation.set(u * 3 + i, u * 2, i)
      })
    })
  }

  private blackHole() {
    const hole = this.add(new THREE.Group())
    hole.add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 16), new THREE.MeshBasicMaterial({ color: 0x000000 })))
    for (const [r, c] of [[0.3, 0xa060ff], [0.42, 0xff70d0], [0.56, 0x6040ff]] as const) hole.add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 6, 40), glow(c, 0.7)))
    this.update.push(({ w, fire, hit, target, dir }) => {
      const open = clamp((w - fire) / 300) * (1 - clamp((w - hit - 1500) / 260))
      hole.visible = open > 0
      hole.position.set(target.x + dir * 0.55, target.y + 0.35, target.z - 0.2)
      hole.scale.setScalar(open)
      hole.children.forEach((c, i) => c.rotation.set(1.2 + i * 0.25, w / (260 + i * 70), 0))
      this.group.userData.hole = hole.position
    })
  }

  private pit() {
    const pool = this.add(new THREE.Mesh(new THREE.CircleGeometry(0.75, 32), new THREE.MeshBasicMaterial({ color: 0x050103, transparent: true, opacity: 0.96, depthWrite: false })))
    pool.rotation.x = -Math.PI / 2
    const arms = Array.from({ length: 7 }, (_, i) => {
      const t = this.add(new THREE.Group())
      // A tentacle: a tapering chain of beads that curls.
      for (let j = 0; j < 9; j++) t.add(new THREE.Mesh(new THREE.SphereGeometry(0.075 - j * 0.007, 8, 6), new THREE.MeshLambertMaterial({ color: i % 2 ? 0x2a0a22 : 0x1a0614, emissive: 0x200010 })))
      return t
    })
    this.update.push(({ w, fire, hit, target }) => {
      const open = clamp((w - fire) / 350)
      pool.visible = open > 0
      pool.position.set(target.x, 0.02, target.z)
      pool.scale.setScalar(open)
      const rise = clamp((w - fire - 120) / 320) * (1 - clamp((w - hit - 1500) / 300))
      arms.forEach((t, i) => {
        t.visible = rise > 0
        const a = (i / arms.length) * Math.PI * 2
        t.position.set(target.x + Math.cos(a) * 0.55, 0, target.z + Math.sin(a) * 0.45)
        t.children.forEach((bead, j) => {
          const u = j / 8, lean = u * u * 0.55, sway = Math.sin(w / 170 + i + j * 0.6) * 0.06 * u
          bead.position.set(-Math.cos(a) * lean + sway, u * 1.05 * rise, -Math.sin(a) * lean + sway)
        })
      })
    })
  }

  private halo() {
    const rings = [0, 1, 2].map(() => this.add(new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.02, 6, 40), glow(0xb070ff, 0.75))))
    this.update.push(({ w, fire, hit, target }) => {
      rings.forEach((r, i) => {
        r.visible = w > fire && w < hit + 700
        const u = ((w - fire) / 420 + i / 3) % 1
        r.position.set(target.x, target.y - 0.7 + u * 1.3, target.z)
        r.rotation.x = Math.PI / 2
        r.scale.setScalar(1 - u * 0.4)
      })
    })
  }
}
