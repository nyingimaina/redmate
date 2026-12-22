// The finishing weapons, built from simple shapes: nothing to download. Each points along +X with
// the grip at the origin; `reach` is how far out its business end is.
import * as THREE from 'three'
import type { WeaponId } from './finishers'

export interface Built { group: THREE.Group; reach: number }

const STEEL = 0xcfd4dc, IRON = 0x3c4049, WOOD = 0x5a3a22, BRASS = 0xc9962e, RED = 0xa4101a, BONE = 0xe4dcc4

export function buildArm(id: WeaponId): Built {
  const group = new THREE.Group()
  const mat = (color: number, glow = 0) => new THREE.MeshLambertMaterial({ color, emissive: glow ? color : 0, emissiveIntensity: glow })
  const add = (geo: THREE.BufferGeometry, color: number, x: number, y = 0, z = 0, glow = 0) => {
    const m = new THREE.Mesh(geo, mat(color, glow)); m.position.set(x, y, z); group.add(m); return m
  }
  const box = (w: number, h: number, d: number, color: number, x: number, y = 0, z = 0, glow = 0) => add(new THREE.BoxGeometry(w, h, d), color, x, y, z, glow)
  /** A rod along X. */
  const rod = (r: number, len: number, color: number, x: number, y = 0, z = 0, glow = 0) => { const m = add(new THREE.CylinderGeometry(r, r, len, 10), color, x, y, z, glow); m.rotation.z = Math.PI / 2; return m }
  const ball = (r: number, color: number, x: number, y = 0, glow = 0) => add(new THREE.IcosahedronGeometry(r, 1), color, x, y, 0, glow)
  const ring = (r: number, t: number, color: number, x: number, glow = 0) => { const m = add(new THREE.TorusGeometry(r, t, 6, 18), color, x, 0, 0, glow); m.rotation.y = Math.PI / 2; return m }
  const spike = (r: number, len: number, color: number, x: number, y: number, angle = -Math.PI / 2) => { const m = add(new THREE.ConeGeometry(r, len, 6), color, x, y); m.rotation.z = angle; return m }
  const toothed = (r: number, x: number, y = 0) => {
    const d = add(new THREE.CylinderGeometry(r, r, 0.015, 24), STEEL, x, y); d.rotation.x = Math.PI / 2
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; spike(0.022, 0.06, STEEL, x + Math.cos(a) * r, y + Math.sin(a) * r, a - Math.PI / 2 - 0.5) }
    ball(0.03, IRON, x, y)
  }

  switch (id) {
    case 'chainsaw':
      box(0.3, 0.17, 0.12, RED, 0.12, 0.02); box(0.1, 0.05, 0.14, IRON, 0, 0.13); rod(0.018, 0.16, IRON, -0.08)
      box(0.62, 0.11, 0.024, STEEL, 0.57)
      for (let i = 0; i < 11; i++) { spike(0.016, 0.04, IRON, 0.3 + i * 0.055, 0.07, -0.4); spike(0.016, 0.04, IRON, 0.3 + i * 0.055, -0.07, Math.PI + 0.4) }
      return { group, reach: 0.88 }
    case 'shotgun':
      for (const y of [0.02, 0.07]) rod(0.022, 0.62, IRON, 0.4, y)
      box(0.2, 0.07, 0.07, IRON, 0.05, 0.035); box(0.22, 0.05, 0.06, WOOD, 0.3, -0.02); box(0.24, 0.1, 0.05, WOOD, -0.13, -0.02)
      return { group, reach: 0.72 }
    case 'revolver':
      rod(0.018, 0.28, STEEL, 0.22, 0.07); rod(0.04, 0.08, IRON, 0.06, 0.055); box(0.05, 0.14, 0.035, WOOD, -0.01, -0.02).rotation.z = 0.3
      return { group, reach: 0.37 }
    case 'crossbow':
      box(0.55, 0.05, 0.06, WOOD, 0.18, 0.02); box(0.04, 0.04, 0.6, IRON, 0.42, 0.04); box(0.008, 0.008, 0.58, BONE, 0.24, 0.05); rod(0.009, 0.36, BONE, 0.38, 0.06)
      return { group, reach: 0.58 }
    case 'longbow': {
      const bow = add(new THREE.TorusGeometry(0.55, 0.018, 6, 24, Math.PI * 0.62), WOOD, -0.33); bow.rotation.z = -Math.PI * 0.31
      box(0.008, 0.93, 0.008, BONE, -0.02); rod(0.008, 0.5, BONE, 0.14)
      return { group, reach: 0.4 }
    }
    case 'throwaxe':
      rod(0.022, 0.5, WOOD, 0.18); box(0.14, 0.2, 0.025, IRON, 0.38, 0.09); box(0.16, 0.05, 0.02, STEEL, 0.38, 0.2)
      return { group, reach: 0.45 }
    case 'sawdisc':
      rod(0.02, 0.14, IRON, 0.05); toothed(0.19, 0.3)
      return { group, reach: 0.45 }
    case 'launcher':
      rod(0.075, 0.95, 0x55603a, 0.2, 0.09); ring(0.085, 0.016, IRON, 0.68).position.y = 0.09; ring(0.09, 0.02, IRON, -0.28).position.y = 0.09
      box(0.05, 0.14, 0.04, IRON, 0.02, -0.02)
      return { group, reach: 0.74 }
    case 'flamer':
      rod(0.03, 0.6, IRON, 0.3); rod(0.055, 0.14, BRASS, 0.64); rod(0.075, 0.34, RED, 0.05, -0.1); ball(0.03, 0xffa020, 0.74, -0.05, 0.9)
      return { group, reach: 0.74 }
    case 'plasma':
      rod(0.035, 0.24, IRON, 0.02); ring(0.05, 0.014, BRASS, 0.15); rod(0.022, 0.9, 0xfff2c0, 0.62, 0, 0, 1)
      { const halo = rod(0.048, 0.92, 0xff8a10, 0.62); halo.material = new THREE.MeshBasicMaterial({ color: 0xff8a10, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }) as unknown as THREE.MeshLambertMaterial }
      return { group, reach: 1.05 }
    case 'raygun':
      rod(0.045, 0.3, 0x9fb6c8, 0.14, 0.05); for (const x of [0.22, 0.29, 0.36]) ring(0.06 - (x - 0.22) * 0.12, 0.012, BRASS, x).position.y = 0.05
      ball(0.035, 0x50ff70, 0.43, 0.05, 1); box(0.05, 0.13, 0.035, IRON, 0, -0.02)
      return { group, reach: 0.46 }
    case 'cryo':
      rod(0.055, 0.5, 0xbfd4e0, 0.24, 0.04); rod(0.075, 0.2, 0x3a6fa8, 0.02, 0.04); for (const x of [0.3, 0.4]) ring(0.07, 0.012, 0x8fe4ff, x, 0.8).position.y = 0.04
      rod(0.035, 0.1, 0xe8fbff, 0.53, 0.04, 0, 0.6)
      return { group, reach: 0.58 }
    case 'coil':
      rod(0.03, 0.5, IRON, 0.18); for (let i = 0; i < 6; i++) ring(0.065, 0.01, BRASS, 0.2 + i * 0.045); ball(0.07, 0x9fd8ff, 0.52, 0, 1)
      return { group, reach: 0.58 }
    case 'gravity':
      box(0.3, 0.14, 0.12, 0x2c2f3a, 0.1); for (const z of [0.07, -0.07]) box(0.28, 0.03, 0.025, STEEL, 0.34, 0, z); box(0.28, 0.025, 0.03, STEEL, 0.34, 0.08); ball(0.055, 0xb070ff, 0.32, 0, 1)
      return { group, reach: 0.48 }
    case 'voidorb':
      ring(0.09, 0.012, BRASS, 0.16); ball(0.06, 0x14081f, 0.16); ring(0.12, 0.006, 0xa060ff, 0.16, 1)
      return { group, reach: 0.3 }
    case 'scythe': {
      rod(0.02, 1.3, 0x241610, 0.35)
      const blade = add(new THREE.TorusGeometry(0.42, 0.028, 4, 20, Math.PI * 0.55), STEEL, 0.6, -0.4); blade.rotation.z = Math.PI * 0.22; blade.scale.z = 0.4
      return { group, reach: 0.92 }
    }
    case 'hook': {
      for (let i = 0; i < 4; i++) { const l = add(new THREE.TorusGeometry(0.032, 0.008, 5, 10), IRON, 0.05 + i * 0.055); l.rotation.x = (i % 2) * Math.PI / 2 }
      const bend = add(new THREE.TorusGeometry(0.09, 0.016, 6, 16, Math.PI * 1.4), STEEL, 0.34); bend.rotation.z = -Math.PI * 0.7
      return { group, reach: 0.44 }
    }
    case 'cleaver':
      rod(0.028, 0.22, WOOD, 0); box(0.46, 0.26, 0.02, STEEL, 0.34, 0.08); box(0.46, 0.03, 0.028, IRON, 0.34, 0.21)
      return { group, reach: 0.55 }
    case 'skullstaff':
      rod(0.022, 1.0, 0x2a1a14, 0.25); ball(0.085, BONE, 0.82); for (const z of [0.035, -0.035]) add(new THREE.SphereGeometry(0.02, 8, 6), 0x60ff90, 0.88, 0.02, z, 1)
      spike(0.025, 0.13, BONE, 0.8, 0.11, 0); spike(0.025, 0.13, BONE, 0.8, -0.11, Math.PI)
      return { group, reach: 0.9 }
    case 'pitchfork':
      rod(0.022, 0.95, WOOD, 0.2); box(0.04, 0.3, 0.035, IRON, 0.68); for (const y of [-0.13, 0, 0.13]) { rod(0.012, 0.26, IRON, 0.82, y); spike(0.016, 0.07, STEEL, 0.98, y) }
      return { group, reach: 1.0 }
  }
}
