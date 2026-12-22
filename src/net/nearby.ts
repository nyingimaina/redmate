// Phones on the same Wi-Fi or hotspot finding each other. The Android side (NearbyPlugin.java)
// advertises a local network service and opens a plain socket; browsers cannot do either.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import type { Link } from './link'

export interface Player { id: string; name: string }

interface NearbyPlugin {
  start(o: { name: string }): Promise<void>
  stop(): Promise<void>
  connect(o: { id: string }): Promise<void>
  answer(o: { accept: boolean }): Promise<void>
  send(o: { text: string }): Promise<void>
  disconnect(): Promise<void>
  listen(): Promise<void>
  addListener(event: string, fn: (data: any) => void): Promise<PluginListenerHandle>
}

export const nearbyAvailable = () => Capacitor.getPlatform() === 'android'
const Nearby = registerPlugin<NearbyPlugin>('Nearby')
let connection = 0 // which link the plugin's one socket belongs to

export interface Handlers {
  players(list: Player[]): void
  /** Someone wants to play: resolve true to accept. */
  request(name: string): Promise<boolean>
  /** `host` is whoever sent the request. */
  connected(link: Link, host: boolean): void
  failed(reason: string): void
}

export async function findPlayers(name: string, on: Handlers) {
  const found = new Map<string, string>()
  const list = () => on.players([...found].map(([id, n]) => ({ id, name: n })))
  let link: Link | undefined
  const drop = (hs: PluginListenerHandle[]) => { for (const h of hs.splice(0)) void h.remove() }
  const line: PluginListenerHandle[] = [] // lives as long as the connection
  const search: PluginListenerHandle[] = await Promise.all([ // lives only while looking
    Nearby.addListener('found', (p: Player) => { found.set(p.id, p.name); list() }),
    Nearby.addListener('lost', (p: Player) => { found.delete(p.id); list() }),
    Nearby.addListener('request', async (p: { name: string }) => { await Nearby.answer({ accept: await on.request(p.name) }) }),
    Nearby.addListener('connected', async (c: { host: boolean }) => {
      const mine = ++connection
      drop(search)
      link = {
        send: (text) => { if (mine === connection) void Nearby.send({ text }) },
        close: () => { drop(line); if (mine === connection) void Nearby.disconnect() },
      }
      line.push(
        await Nearby.addListener('message', (m: { text: string }) => { if (mine === connection) link?.onText?.(m.text) }),
        await Nearby.addListener('closed', () => { if (mine === connection) link?.onClose?.() }),
      )
      on.connected(link, c.host)
      await Nearby.listen()
      void Nearby.stop() // no longer looking; the line stays open
    }),
    Nearby.addListener('failed', (f: { reason: string }) => on.failed(f.reason)),
  ])
  await Nearby.start({ name })
  return {
    connect: (id: string) => Nearby.connect({ id }),
    async stop() {
      await Nearby.stop()
      drop(search)
    },
  }
}
