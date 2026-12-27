// Saved games on this device, newest first. Separate from the rating database on purpose.
import type { GameRecord } from './record'

export interface Backend {
  all(): Promise<GameRecord[]>
  put(record: GameRecord): Promise<void>
  remove(id: string): Promise<void>
}

export function createStore(backend: Backend, limit = 200) {
  const list = async () => (await backend.all()).sort((a, b) => b.date - a.date)
  return {
    list,
    get: async (id: string) => (await backend.all()).find((r) => r.id === id),
    async save(record: GameRecord) {
      await backend.put(record)
      for (const old of (await list()).slice(limit)) await backend.remove(old.id)
    },
  }
}

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('redmate-review', 1)
    r.onupgradeneeded = () => { r.result.createObjectStore('games', { keyPath: 'id' }) }
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
async function run<T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('games', mode), request = ask(tx.objectStore('games'))
    tx.oncomplete = () => { db.close(); resolve(request.result as T) }
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error) }
  })
}

export const deviceBackend: Backend = {
  all: () => run<GameRecord[]>('readonly', (s) => s.getAll()),
  put: async (record) => { await run('readwrite', (s) => s.put(record)) },
  remove: async (id) => { await run('readwrite', (s) => s.delete(id)) },
}
