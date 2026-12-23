// A direct WebRTC line, introduced by hand: the inviter sends a code, the friend sends one back.
// No signalling, STUN or relay server is configured, so it reaches devices that can see each other
// (same Wi-Fi or hotspot, and some IPv6 networks), not across every internet connection.
import type { Link } from './link'

export async function squeeze(text: string) {
  const bytes = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export async function unsqueeze(code: string) {
  const bin = atob(code.trim().replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
}

/** Waits until the connection knows its addresses (or gives up waiting after a few seconds). */
export async function gathered(pc: RTCPeerConnection) {
  if (pc.iceGatheringState !== 'complete') {
    await new Promise<void>((done) => {
      const timer = setTimeout(done, 3000)
      pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(timer); done() } })
    })
  }
}

/** The local description once all addresses are gathered, packed into a short code. */
async function codeFor(pc: RTCPeerConnection) {
  await gathered(pc)
  return squeeze(JSON.stringify(pc.localDescription))
}

async function describe(code: string, type: 'offer' | 'answer'): Promise<RTCSessionDescriptionInit> {
  const d = JSON.parse(await unsqueeze(code))
  if (d?.type !== type) throw new Error(type === 'offer' ? 'That is not an invite code' : 'That is not a reply code')
  return d
}

function linkFor(pc: RTCPeerConnection, channel: RTCDataChannel): Link {
  const link: Link = { send: (t) => { if (channel.readyState === 'open') channel.send(t) }, close: () => pc.close() }
  channel.onmessage = (e) => link.onText?.(String(e.data))
  channel.onclose = () => link.onClose?.()
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') link.onClose?.() })
  return link
}
export const opened = (pc: RTCPeerConnection, channel: RTCDataChannel) => new Promise<Link>((resolve, reject) => {
  const link = linkFor(pc, channel)
  if (channel.readyState === 'open') return resolve(link)
  channel.onopen = () => resolve(link)
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') reject(new Error('Could not reach the other device')) })
})

export async function invite() {
  const pc = new RTCPeerConnection({ iceServers: [] })
  const channel = pc.createDataChannel('chess')
  await pc.setLocalDescription(await pc.createOffer())
  return {
    code: await codeFor(pc),
    async accept(reply: string): Promise<Link> {
      await pc.setRemoteDescription(await describe(reply, 'answer'))
      return opened(pc, channel)
    },
    cancel: () => pc.close(),
  }
}

export async function join(code: string) {
  const offer = await describe(code, 'offer')
  const pc = new RTCPeerConnection({ iceServers: [] })
  const link = new Promise<Link>((resolve, reject) => { pc.ondatachannel = (e) => opened(pc, e.channel).then(resolve, reject) })
  await pc.setRemoteDescription(offer)
  await pc.setLocalDescription(await pc.createAnswer())
  return { code: await codeFor(pc), link, cancel: () => pc.close() }
}
