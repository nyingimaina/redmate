// One tap to a game across the internet, with no server of our own. Both devices go to public
// WebTorrent trackers under a name derived from the invitation's words, swap connection details
// there (locked with a key from the same words), then talk directly. A public STUN service tells each
// its own address. Neither service ever carries a move.
import type { Link } from './link'
import { opened, squeeze, unsqueeze, gathered } from './webrtc'

const TRACKERS = ['wss://tracker.openwebtorrent.com', 'wss://tracker.webtorrent.dev']
const STUN: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }]

async function secrets(words: string) {
  const enc = new TextEncoder()
  const base = await crypto.subtle.importKey('raw', enc.encode(words), 'PBKDF2', false, ['deriveBits'])
  // Deliberately slow, so the words are costly to guess from what a tracker sees.
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('redmate-invite'), iterations: 600_000 }, base, 416))
  const room = String.fromCharCode(...bits.slice(0, 20))
  const key = await crypto.subtle.importKey('raw', bits.slice(20, 52), 'AES-GCM', false, ['encrypt', 'decrypt'])
  return { room, key }
}

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u))
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
async function seal(key: CryptoKey, description: RTCSessionDescription) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = new TextEncoder().encode(await squeeze(JSON.stringify(description)))
  return `${b64(iv)}.${b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data)))}`
}
async function open(key: CryptoKey, sealed: string, type: 'offer' | 'answer'): Promise<RTCSessionDescriptionInit> {
  const [iv, data] = sealed.split('.')
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(iv!) }, key, bytes(data!))
  const d = JSON.parse(await unsqueeze(new TextDecoder().decode(plain)))
  if (d?.type !== type) throw new Error('unexpected message')
  return d
}

const id = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(16).padStart(2, '0')).join('')

/** A seat in the room on every tracker, kept (and regained) until closed. */
function room(info_hash: string, heard: (msg: any, reply: (m: object) => void) => void, hello: () => object, every: number) {
  const peer_id = id()
  let live = true, reached = false
  const sockets = new Set<WebSocket>()
  const timers: ReturnType<typeof setTimeout>[] = []
  const frame = (more: object) => JSON.stringify({ action: 'announce', info_hash, peer_id, uploaded: 0, downloaded: 0, left: 1, ...more })
  const sit = (url: string) => {
    if (!live) return
    const ws = new WebSocket(url)
    sockets.add(ws)
    const say = (m: object) => { if (ws.readyState === 1) ws.send(frame(m)) }
    ws.onopen = () => { reached = true; say(hello()) }
    ws.onmessage = (e) => { try { const m = JSON.parse(e.data); if (m.info_hash === info_hash && m.peer_id !== peer_id) heard(m, say) } catch { /* not for us */ } }
    const again = setInterval(() => say(hello()), every)
    ws.onclose = () => { clearInterval(again); sockets.delete(ws); if (live) timers.push(setTimeout(() => sit(url), 3000)) }
    timers.push(again)
  }
  TRACKERS.forEach(sit)
  return {
    get reached() { return reached },
    close() { live = false; for (const t of timers) clearTimeout(t); for (const s of sockets) s.close() },
  }
}

export interface Meeting { link: Promise<Link>; cancel(): void }

function meeting(run: (keys: Awaited<ReturnType<typeof secrets>>, done: (l: Link) => void, fail: (e: Error) => void, cleanups: (() => void)[]) => Promise<void>, words: string): Meeting {
  const cleanups: (() => void)[] = []
  let cancelled = false, settled = false
  const clean = () => { for (const c of cleanups.splice(0)) c() }
  const link = new Promise<Link>((resolve, reject) => {
    const fail = (e: Error) => { if (!settled) { settled = true; clean(); reject(e) } }
    const done = (l: Link) => { if (!settled && !cancelled) { settled = true; resolve(l); setTimeout(clean, 500) } }
    secrets(words).then((keys) => (cancelled ? undefined : run(keys, done, fail, cleanups))).catch(fail)
  })
  return { link, cancel: () => { cancelled = true; if (!settled) clean() } }
}

/** The inviter waits in the room for whoever knows the words. */
export function meetAsHost(words: string): Meeting {
  return meeting(async ({ room: hash, key }, done, _fail, cleanups) => {
    let pc: RTCPeerConnection | undefined, offered = '', answer: Promise<string> | undefined, connected = false
    cleanups.push(() => { if (!connected) pc?.close() })
    const seat = room(hash, (m, say) => {
      if (!m.offer?.sdp || connected) return
      void (async () => {
        if (m.offer.sdp !== offered) {
          const offer = await open(key, m.offer.sdp, 'offer') // throws unless they hold the words
          if (m.offer.sdp === offered) return
          offered = m.offer.sdp
          pc?.close()
          const mine = (pc = new RTCPeerConnection({ iceServers: STUN }))
          mine.ondatachannel = (e) => opened(mine, e.channel).then((l) => { connected = true; done(l) }, () => { offered = '' })
          answer = (async () => {
            await mine.setRemoteDescription(offer)
            await mine.setLocalDescription(await mine.createAnswer())
            await gathered(mine)
            return seal(key, mine.localDescription!)
          })()
        }
        say({ to_peer_id: m.peer_id, offer_id: m.offer_id, answer: { type: 'answer', sdp: await answer! } })
      })().catch(() => { /* a stranger or a stale offer */ })
    }, () => ({ numwant: 0 }), 15_000)
    cleanups.push(seat.close)
  }, words)
}

/** The friend who tapped the link knocks until the inviter answers. */
export function meetAsGuest(words: string): Meeting {
  return meeting(async ({ room: hash, key }, done, fail, cleanups) => {
    const pc = new RTCPeerConnection({ iceServers: STUN })
    const channel = pc.createDataChannel('chess')
    let connected = false, answered = false
    cleanups.push(() => { if (!connected) pc.close() })
    await pc.setLocalDescription(await pc.createOffer())
    await gathered(pc)
    const offers = [{ offer_id: id(), offer: { type: 'offer', sdp: await seal(key, pc.localDescription!) } }]
    const seat = room(hash, (m) => {
      if (!m.answer?.sdp || answered) return
      void open(key, m.answer.sdp, 'answer').then(async (d) => {
        if (answered) return
        answered = true
        await pc.setRemoteDescription(d)
        opened(pc, channel).then((l) => { connected = true; done(l) }, () => fail(new Error('Your networks would not connect. Try the same Wi-Fi or a hotspot.')))
        setTimeout(() => { if (!connected) fail(new Error('Your networks would not connect. Try the same Wi-Fi or a hotspot.')) }, 20_000)
      }).catch(() => {})
    }, () => (answered ? { numwant: 0 } : { numwant: 2, offers }), 4000)
    cleanups.push(seat.close)
    const quiet = setTimeout(() => { if (!answered) fail(new Error(seat.reached ? 'No answer. Ask your friend to keep the invite open, then try again.' : 'Could not reach the meeting point. Check your internet, or use a code.')) }, 90_000)
    cleanups.push(() => clearTimeout(quiet))
  }, words)
}
