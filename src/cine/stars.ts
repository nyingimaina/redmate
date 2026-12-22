// The cartoon halo of stars round a dazed king's head: whoever wears it has lost.
import * as THREE from 'three'

const COUNT = 5

export class Stars {
  readonly group = new THREE.Group()
  private stars: THREE.Mesh[] = []

  constructor() {
    const shape = new THREE.Shape()
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.42 : 1
      shape[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r)
    }
    const geometry = new THREE.ShapeGeometry(shape)
    for (let i = 0; i < COUNT; i++) {
      // Gold on a dark rim, so they read against both a pale king and a dark sky.
      const star = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide, toneMapped: false, transparent: true }))
      const rim = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0x3a1400, side: THREE.DoubleSide, toneMapped: false, transparent: true }))
      rim.scale.setScalar(1.4)
      rim.position.z = -0.02
      star.add(rim)
      this.stars.push(star)
      this.group.add(star)
    }
  }

  /** Circle above `head` at scene time `ms`; `show` 0..1 fades them. Always faces the camera. */
  update(head: THREE.Vector3, size: number, ms: number, show: number, camera: THREE.Camera) {
    this.group.visible = show > 0.01
    this.stars.forEach((star, i) => {
      const a = ms / 260 + (i / COUNT) * Math.PI * 2
      star.position.set(head.x + Math.cos(a) * 0.27 * size, head.y + (0.3 + Math.sin(a * 2) * 0.03) * size, head.z + Math.sin(a) * 0.27 * size)
      star.quaternion.copy(camera.quaternion)
      star.rotateZ(ms / 300 + i)
      star.scale.setScalar(0.07 * size * show)
    })
  }
}
