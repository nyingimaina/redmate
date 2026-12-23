// Keys and records on this device (IndexedDB, which can hold a key without exposing it).
import type { Store } from './live'
import type { GameRecord } from './record'

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('redmate-rank', 1)
    r.onupgradeneeded = () => { r.result.createObjectStore('keys'); r.result.createObjectStore('records', { keyPath: 'id' }) }
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
async function run<T>(name: 'keys' | 'records', mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(name, mode), request = ask(tx.objectStore(name))
    tx.oncomplete = () => { db.close(); resolve(request.result as T) }
    tx.onerror = () => { db.close(); reject(tx.error) }
  })
}

export const deviceStore: Store = {
  keys: () => run<CryptoKeyPair | undefined>('keys', 'readonly', (s) => s.get('me')),
  setKeys: async (k) => { await run('keys', 'readwrite', (s) => s.put(k, 'me')) },
  records: () => run<{ id: string; record: GameRecord; sent: boolean }[]>('records', 'readonly', (s) => s.getAll()),
  save: async (id, record, sent) => { await run('records', 'readwrite', (s) => s.put({ id, record, sent })) },
}
