// What the player has done, kept on this device: skills, puzzles seen, and the numbers shown to them.
import type { GameRecord } from '../review/record'
import type { ExplainedMove } from '../review/explained'
import type { Deck } from './deck'
import type { Puzzle } from './puzzles'
import { placed } from './placement'
import { attempt, skillFor, type Records, type SkillId } from './skills'

const KEY = 'bc:learn'
interface Saved { records: Records; seen: string[]; placed: boolean; weak: SkillId[]; cards: boolean[] }
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>

export function createProgress(storage: Storage, now: () => number = Date.now) {
  const load = (): Saved => {
    const empty: Saved = { records: {}, seen: [], placed: false, weak: [], cards: [] }
    try {
      return { ...empty, ...JSON.parse(storage.getItem(KEY) ?? '{}') }
    } catch {
      return empty
    }
  }
  const change = (edit: (s: Saved) => void) => {
    const s = load()
    edit(s)
    storage.setItem(KEY, JSON.stringify(s))
  }
  /** Local calendar day: "two different days" means two dates. */
  const day = () => { const d = new Date(now()); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate() }
  return {
    records: () => load().records,
    seen: () => load().seen,
    placed: () => load().placed,
    weak: () => load().weak,
    cardRate: () => { const c = load().cards; return c.length ? c.filter(Boolean).length / c.length : undefined },
    tried(skill: SkillId, ok: boolean, puzzle?: string) {
      change((s) => {
        s.records = attempt(s.records, skill, ok, day())
        if (puzzle) s.seen = [...s.seen.filter((id) => id !== puzzle), puzzle].slice(-2000)
      })
    },
    /** A clear mistake in a real game. */
    slipped(skill: SkillId) {
      change((s) => {
        s.records = attempt(s.records, skill, false, day())
        s.weak = [skill, ...s.weak.filter((w) => w !== skill)].slice(0, 5)
      })
    },
    card(ok: boolean) { change((s) => { s.cards = [...s.cards, ok].slice(-20) }) },
    place(results: { puzzle: Puzzle; right: boolean }[]) {
      change((s) => {
        s.records = placed(s.records, results, day())
        s.seen = [...s.seen, ...results.map((r) => r.puzzle.id)]
        s.placed = true
      })
    },
  }
}
export type Progress = ReturnType<typeof createProgress>

/** The deck, unchanged for its users, with mistakes and card results also moving the skills. */
export function trackedDeck(deck: Deck, progress: Progress): Deck {
  return {
    all: deck.all,
    async add(cards) {
      const known = new Set((await deck.all()).map((c) => c.id))
      await deck.add(cards)
      for (const c of cards) if (!known.has(c.id) && c.skill) progress.slipped(skillFor(c.skill))
    },
    async save(card) {
      const old = (await deck.all()).find((c) => c.id === card.id)
      await deck.save(card)
      if (!old) return
      const solved = card.step > old.step
      if (!solved && card.misses === old.misses) return // right after a hint proves nothing either way
      progress.card(solved)
      if (card.skill) progress.tried(skillFor(card.skill), solved)
    },
  }
}

const MATERIAL = new Set(['hanging', 'exchange', 'fork'])

/** Pieces given away per game, over the last twenty reviewed. */
export function blundersPerGame(games: GameRecord[]): number | undefined {
  const reviewed = games.filter((g) => g.review).slice(0, 20)
  if (!reviewed.length) return
  const count = reviewed.reduce((n, g) => n + (g.review!.moves as ExplainedMove[])
    .filter((m) => g.sides.includes(m.mover) && m.mark === 'blunder' && m.why && MATERIAL.has(m.why.kind)).length, 0)
  return count / reviewed.length
}
