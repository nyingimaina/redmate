// Turns the downloaded source art (kept outside the repo, in ../assets-raw) into what the app ships:
//   - Rocketbox TGA colour textures -> 1024px JPEG
//   - Quaternius animation libraries -> skeleton + only the clips the scene uses
// Run: node tools/convert-assets.mjs
import fs from 'node:fs'
import path from 'node:path'
import jpeg from 'jpeg-js'

const RAW = '../assets-raw', OUT = 'public/cine'

function readTga(file) {
  const b = fs.readFileSync(file)
  const idLen = b[0], type = b[2], w = b.readUInt16LE(12), h = b.readUInt16LE(14), bpp = b[16] / 8, topDown = !!(b[17] & 0x20)
  if (type !== 2) throw new Error(`${file}: only uncompressed true-colour TGA is handled (type ${type})`)
  return { w, h, bpp, topDown, data: b.subarray(18 + idLen) }
}
function toJpeg(src, dst, max = 1024) {
  const t = readTga(src)
  const f = Math.max(1, Math.ceil(Math.max(t.w, t.h) / max))
  const w = t.w / f, h = t.h / f, out = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, bl = 0
    for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) {
      const sy = y * f + j, row = t.topDown ? sy : t.h - 1 - sy
      const p = (row * t.w + x * f + i) * t.bpp
      bl += t.data[p]; g += t.data[p + 1]; r += t.data[p + 2]
    }
    const o = (y * w + x) * 4, n = f * f
    out[o] = r / n; out[o + 1] = g / n; out[o + 2] = bl / n; out[o + 3] = 255
  }
  fs.writeFileSync(dst, jpeg.encode({ data: out, width: w, height: h }, 82).data)
}

for (const [dir, prefix, name] of [['Military_Male_01', 'sm002', 'm'], ['Military_Female_01', 'sf003', 'f']]) {
  const src = path.join(RAW, 'rocketbox', dir), dst = path.join(OUT, name)
  fs.mkdirSync(dst, { recursive: true })
  fs.copyFileSync(path.join(src, `${dir}.fbx`), path.join(dst, 'model.fbx'))
  for (const [tga, jpg] of [['body_color_acu', 'body'], ['head_color', 'head'], ['helmet_color_acu', 'helmet'], ['equipment_color_acu', 'equipment'], ['combat_knife_color', 'knife']]) {
    const file = path.join(src, `${prefix}_${tga}.tga`)
    if (fs.existsSync(file)) toJpeg(file, path.join(dst, `${jpg}.jpg`))
  }
}

/** Keep the node hierarchy and the named animations; drop meshes, skins, textures. */
function pruneGlb(src, dst, keep) {
  const b = fs.readFileSync(src)
  const jsonLen = b.readUInt32LE(12)
  const g = JSON.parse(b.subarray(20, 20 + jsonLen))
  const bin = b.subarray(20 + jsonLen + 8)
  const anims = g.animations.filter((a) => keep.includes(a.name))
  const missing = keep.filter((k) => !anims.some((a) => a.name === k))
  if (missing.length) throw new Error(`missing clips: ${missing}`)
  const accessors = [], views = [], chunks = []
  let offset = 0
  const map = new Map()
  const SIZE = { SCALAR: 1, VEC3: 3, VEC4: 4 }, BYTES = { 5126: 4, 5123: 2, 5122: 2, 5121: 1, 5120: 1 }
  const take = (i) => {
    if (map.has(i)) return map.get(i)
    const a = g.accessors[i], v = g.bufferViews[a.bufferView]
    const elem = SIZE[a.type] * BYTES[a.componentType]
    if (v.byteStride && v.byteStride !== elem) throw new Error('interleaved animation data')
    const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
    const data = bin.subarray(start, start + elem * a.count)
    const pad = (4 - (data.length % 4)) % 4
    views.push({ buffer: 0, byteOffset: offset, byteLength: data.length })
    chunks.push(data, Buffer.alloc(pad)); offset += data.length + pad
    accessors.push({ ...a, bufferView: views.length - 1, byteOffset: 0 })
    map.set(i, accessors.length - 1)
    return accessors.length - 1
  }
  for (const a of anims) for (const s of a.samplers) { s.input = take(s.input); s.output = take(s.output) }
  const nodes = g.nodes.map(({ mesh, skin, ...n }) => n)
  const json = { asset: g.asset, scene: g.scene ?? 0, scenes: g.scenes, nodes, animations: anims, accessors, bufferViews: views, buffers: [{ byteLength: offset }] }
  let text = Buffer.from(JSON.stringify(json))
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)])
  const body = Buffer.concat(chunks)
  const head = Buffer.alloc(12); head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + text.length + 8 + body.length, 8)
  const chunk = (len, tag) => { const h = Buffer.alloc(8); h.writeUInt32LE(len, 0); h.writeUInt32LE(tag, 4); return h }
  fs.writeFileSync(dst, Buffer.concat([head, chunk(text.length, 0x4e4f534a), text, chunk(body.length, 0x004e4942), body]))
}

fs.mkdirSync(path.join(OUT, 'anim'), { recursive: true })
pruneGlb(path.join(RAW, 'ual1', 'Universal Animation Library[Standard]', 'Unreal-Godot', 'UAL1_Standard.glb'), path.join(OUT, 'anim', 'ual1.glb'),
  ['Idle_Loop', 'Walk_Loop', 'Sword_Idle', 'Sword_Attack', 'Punch_Cross', 'Spell_Simple_Shoot', 'Pistol_Shoot', 'Hit_Chest', 'Hit_Head', 'Roll', 'Death01', 'Fixing_Kneeling'])
pruneGlb(path.join(RAW, 'ual2', 'Universal Animation Library 2[Standard]', 'Unreal-Godot', 'UAL2_Standard.glb'), path.join(OUT, 'anim', 'ual2.glb'),
  ['Sword_Regular_A', 'Sword_Regular_B', 'Sword_Regular_C', 'Sword_Block', 'Melee_Hook', 'Hit_Knockback'])

fs.writeFileSync(path.join(OUT, 'LICENSES.txt'), `3D scene assets

Character models and textures (folders m/ and f/, converted to smaller JPEG):
Microsoft Rocketbox Avatar Library, https://github.com/microsoft/Microsoft-Rocketbox

${fs.readFileSync(path.join(RAW, 'rocketbox', 'LICENSE.md'), 'utf8').trim()}

Animations (folder anim/, trimmed to the clips used):
Universal Animation Library 1 and 2 by Quaternius (https://quaternius.com), CC0 1.0 Universal.
https://creativecommons.org/publicdomain/zero/1.0/
`)
