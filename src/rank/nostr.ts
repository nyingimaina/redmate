// Public Nostr relays as the noticeboard for game records. Relays insist that each note is signed with
// a secp256k1 key (BIP-340), which WebCrypto lacks. That signature protects nothing of ours (records
// carry their own, checked by every reader), so a throwaway key and this small signer are enough.
const P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n
const G: Point = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n]
type Point = [bigint, bigint] | null

const mod = (a: bigint, m = P) => ((a % m) + m) % m
function inverse(a: bigint) {
  let [r0, r1, s0, s1] = [mod(a), P, 1n, 0n]
  while (r1) { const q = r0 / r1; [r0, r1, s0, s1] = [r1, r0 - q * r1, s1, s0 - q * s1] }
  return mod(s0)
}
function add(a: Point, b: Point): Point {
  if (!a) return b
  if (!b) return a
  if (a[0] === b[0] && a[1] !== b[1]) return null
  const l = a[0] === b[0] ? mod(3n * a[0] * a[0] * inverse(2n * a[1])) : mod((b[1] - a[1]) * inverse(b[0] - a[0]))
  const x = mod(l * l - a[0] - b[0])
  return [x, mod(l * (a[0] - x) - a[1])]
}
function times(k: bigint, p: Point = G): Point {
  let out: Point = null
  for (; k; k >>= 1n, p = add(p, p)) if (k & 1n) out = add(out, p)
  return out
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
const big = (b: Uint8Array) => BigInt(`0x${hex(b)}`)
const bytes32 = (n: bigint) => Uint8Array.from(n.toString(16).padStart(64, '0').match(/../g)!, (h) => parseInt(h, 16))
const sha = async (...parts: Uint8Array[]) => new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(parts.flatMap((p) => [...p]))))
const enc = new TextEncoder()
async function tagged(tag: string, ...parts: Uint8Array[]) {
  const t = await sha(enc.encode(tag))
  return sha(t, t, ...parts)
}

export async function schnorr(message: Uint8Array, secret = big(crypto.getRandomValues(new Uint8Array(32))) % (N - 1n) + 1n) {
  const pub = times(secret)!
  const d = pub[1] & 1n ? N - secret : secret, px = bytes32(pub[0])
  const k0 = big(await tagged('BIP0340/nonce', bytes32(d), px, message, crypto.getRandomValues(new Uint8Array(32)))) % N
  const R = times(k0)!
  const k = R[1] & 1n ? N - k0 : k0
  const e = big(await tagged('BIP0340/challenge', bytes32(R[0]), px, message)) % N
  return { pubkey: hex(px), sig: hex(bytes32(R[0])) + hex(bytes32((k + e * d) % N)) }
}

const RELAYS = ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net']
const KIND = 30078 // application data
export const TOPIC = 'redmate-rank-v1'

function talk<T>(url: string, run: (ws: WebSocket, done: (v: T) => void) => void, otherwise: T) {
  return new Promise<T>((resolve) => {
    let ws: WebSocket, over = false
    // Closing a socket that is still connecting raises its error event at once: only finish once.
    const done = (v: T) => { if (over) return; over = true; clearTimeout(timer); resolve(v); try { ws.close() } catch { /* already */ } }
    const timer = setTimeout(() => done(otherwise), 8000)
    try { ws = new WebSocket(url) } catch { return done(otherwise) }
    ws.onerror = () => done(otherwise)
    run(ws, done)
  })
}

/** Puts one note on every relay. True if any of them took it. */
export async function publish(id: string, content: string, topic = TOPIC) {
  const created = Math.floor(Date.now() / 1000), tags = [['d', id], ['t', topic]]
  const secret = big(crypto.getRandomValues(new Uint8Array(32))) % (N - 1n) + 1n
  const pubkey = hex(bytes32(times(secret)![0]))
  const hash = await sha(enc.encode(JSON.stringify([0, pubkey, created, KIND, tags, content])))
  const { sig } = await schnorr(hash, secret)
  const event = { id: hex(hash), pubkey, created_at: created, kind: KIND, tags, content, sig }
  const taken = await Promise.all(RELAYS.map((url) => talk<boolean>(url, (ws, done) => {
    ws.onopen = () => ws.send(JSON.stringify(['EVENT', event]))
    ws.onmessage = (m) => { const [type, , ok] = JSON.parse(m.data); if (type === 'OK') done(!!ok) }
  }, false)))
  return taken.some(Boolean)
}

/** Every note on the topic that the relays will give us. Unchecked: verify before believing. */
export async function fetchAll(topic = TOPIC, limit = 500): Promise<string[]> {
  const found = new Set<string>()
  await Promise.all(RELAYS.map((url) => talk<void>(url, (ws, done) => {
    ws.onopen = () => ws.send(JSON.stringify(['REQ', 'r', { kinds: [KIND], '#t': [topic], limit }]))
    ws.onmessage = (m) => {
      const [type, , event] = JSON.parse(m.data)
      if (type === 'EVENT' && typeof event?.content === 'string' && event.content.length < 100_000) found.add(event.content)
      else if (type === 'EOSE') done()
    }
  }, undefined)))
  return [...found]
}
