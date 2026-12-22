// "Keep this finish": films the last few seconds of the ending into a video the player owns.
// Nothing is sent anywhere unless they choose to share it, and it carries no player names.
import { Capacitor, registerPlugin } from '@capacitor/core'
import { DOWNLOAD_URL, GAME_NAME } from '../config'

const Native = registerPlugin<{ shareClip(o: { data: string; mime: string; name: string; text: string }): Promise<void> }>('Nearby')
const TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']

const mimeType = () => (typeof MediaRecorder === 'undefined' ? undefined : TYPES.find((t) => MediaRecorder.isTypeSupported(t)))
export const canRecord = () => !!mimeType() && 'captureStream' in HTMLCanvasElement.prototype

export interface Shoot {
  view: HTMLCanvasElement
  /** Draw the ending at this moment into `view`; returns how strong the white flash is, 0..1. */
  frame: (t: number) => number
  from: number
  to: number
  caption: string
  audio?: AudioContext
  sound?: AudioBuffer
  volume: number
  signal: AbortSignal
}

export async function record(s: Shoot): Promise<Blob | undefined> {
  const type = mimeType()
  if (!type) return undefined
  const out = document.createElement('canvas')
  // Video encoders want even sides.
  out.width = Math.min(720, s.view.width) & ~1
  out.height = Math.round((out.width * s.view.height) / s.view.width) & ~1
  const g = out.getContext('2d')!
  const paint = (t: number) => {
    const flash = s.frame(t)
    const w = out.width, h = out.height
    g.drawImage(s.view, 0, 0, w, h)
    if (flash > 0) { g.globalAlpha = flash; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.globalAlpha = 1 }
    const shade = g.createLinearGradient(0, h * 0.78, 0, h)
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,.75)')
    g.fillStyle = shade; g.fillRect(0, h * 0.78, w, h * 0.22)
    g.textAlign = 'center'
    g.fillStyle = '#ffc233'; g.font = `700 ${w * 0.075}px 'Cinzel Decorative', serif`; g.fillText(GAME_NAME.toUpperCase(), w / 2, h - w * 0.085)
    g.fillStyle = '#fff'; g.font = `600 ${w * 0.036}px system-ui, sans-serif`; g.fillText(s.caption, w / 2, h - w * 0.038, w * 0.94)
    // Where to get it, small: a clip travels without the message it was sent with.
    g.fillStyle = 'rgba(255,255,255,.65)'; g.font = `500 ${w * 0.024}px system-ui, sans-serif`; g.fillText('github.com/nyingimaina/redmate', w / 2, h - w * 0.01)
  }
  paint(s.from)

  const stream = out.captureStream(30)
  let source: AudioBufferSourceNode | undefined
  if (s.audio && s.sound && s.volume > 0) {
    await s.audio.resume()
    const tape = s.audio.createMediaStreamDestination()
    const gain = s.audio.createGain(); gain.gain.value = s.volume
    gain.connect(tape); gain.connect(s.audio.destination)
    source = s.audio.createBufferSource(); source.buffer = s.sound; source.connect(gain)
    for (const track of tape.stream.getAudioTracks()) stream.addTrack(track)
  }
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 3_500_000 })
  const parts: Blob[] = []
  recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
  const stopped = new Promise<void>((r) => { recorder.onstop = () => r() })
  recorder.start()
  source?.start(0, s.from / 1000)
  await new Promise<void>((done) => {
    let began = 0
    const tick = (now: number) => {
      began ||= now
      const t = s.from + (now - began)
      if (s.signal.aborted) return done()
      paint(Math.min(t, s.to))
      if (t >= s.to + 500) return done() // hold on the last frame for a moment
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  source?.stop()
  recorder.stop()
  await stopped
  for (const track of stream.getTracks()) track.stop()
  return s.signal.aborted || !parts.length ? undefined : new Blob(parts, { type: type.split(';')[0]! })
}

const base64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
  r.onerror = () => reject(r.error)
  r.readAsDataURL(blob)
})

/** Hand the clip to the player: the share sheet where there is one, otherwise a saved file. */
export async function give(clip: Blob): Promise<'shared' | 'saved' | 'failed'> {
  const name = `${GAME_NAME.toLowerCase().replace(/\s+/g, '-')}-finish.${clip.type.includes('mp4') ? 'mp4' : 'webm'}`
  const text = `${GAME_NAME}: fierce battles, fatal finishes. ${DOWNLOAD_URL}`
  try {
    if (Capacitor.getPlatform() === 'android') {
      await Native.shareClip({ data: await base64(clip), mime: clip.type, name, text })
      return 'shared'
    }
    const file = new File([clip], name, { type: clip.type })
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text }); return 'shared' }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'failed' // they closed the sheet: leave it at that
  }
  if (Capacitor.getPlatform() === 'android') return 'failed'
  const a = document.createElement('a')
  a.href = URL.createObjectURL(clip); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  return 'saved'
}
