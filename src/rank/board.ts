// The leaderboard: what this device holds plus what the relays have, checked and worked out here.
import { fetchAll, publish } from './nostr'
import type { GameRecord } from './record'
import { table } from './table'
import type { Store } from './live'

export async function send(store: Store, id: string, record: GameRecord) {
  if (await publish(id, JSON.stringify(record))) await store.save(id, record, true)
}

/** Records that could not be published when they were made (offline, say). */
export async function sendPending(store: Store) {
  for (const r of await store.records()) if (!r.sent && (r.record.moves.length >= 4 || r.record.concession)) await send(store, r.id, r.record)
}

export async function standings(store: Store, me: string) {
  const mine = (await store.records()).map((r) => r.record)
  const theirs: GameRecord[] = []
  for (const text of await fetchAll()) { try { theirs.push(JSON.parse(text)) } catch { /* junk */ } }
  return table([...mine, ...theirs], me)
}
