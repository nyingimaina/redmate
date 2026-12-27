// The cards kept on this device, and the hook that fills the deck as games are reviewed.
import type { GameRecord } from '../review/record'
import type { createStore } from '../review/store'
import { cardsFrom } from './cards'
import type { Card } from './schedule'

export interface CardBackend {
  all(): Promise<Card[]>
  put(card: Card): Promise<void>
}

export function createDeck(backend: CardBackend) {
  return {
    all: () => backend.all(),
    save: (card: Card) => backend.put(card),
    /** New mistakes only: one already in the deck keeps its progress. */
    async add(cards: Card[]) {
      const known = new Set((await backend.all()).map((c) => c.id))
      for (const c of cards) if (!known.has(c.id)) await backend.put(c)
    },
  }
}
export type Deck = ReturnType<typeof createDeck>

type Games = ReturnType<typeof createStore>

/** The game store, unchanged for its users, with reviewed games also feeding the deck. */
export function withDeck(games: Games, deck: Deck, now: () => number = Date.now) {
  let last: GameRecord | undefined
  return {
    ...games,
    async save(record: GameRecord) {
      await games.save(record)
      if (!record.review) return
      last = record
      await deck.add(cardsFrom(record, now())).catch((e) => console.warn('deck not updated', e))
    },
    /** The game most recently reviewed. */
    reviewed: () => last,
  }
}

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('redmate-learn', 1)
    r.onupgradeneeded = () => { r.result.createObjectStore('cards', { keyPath: 'id' }) }
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
async function run<T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('cards', mode), request = ask(tx.objectStore('cards'))
    tx.oncomplete = () => { db.close(); resolve(request.result as T) }
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error) }
  })
}

export const deviceCards: CardBackend = {
  all: () => run<Card[]>('readonly', (s) => s.getAll()),
  put: async (card) => { await run('readwrite', (s) => s.put(card)) },
}
