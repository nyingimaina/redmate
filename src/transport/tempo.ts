// How quickly this player usually moves, so the AI can keep their rhythm.

const KEEP = 6, AWAY_MS = 60_000

export class Tempo {
  private recent: number[] = []

  /** `away` = the player left the page while thinking: that says nothing about their pace. */
  add(ms: number, away = false) {
    if (away || ms > AWAY_MS || ms <= 0) return
    this.recent.push(ms)
    if (this.recent.length > KEEP) this.recent.shift()
  }

  /** Median of the last few moves; undefined until there are enough to mean something. */
  typical(): number | undefined {
    if (this.recent.length < 3) return undefined
    const s = [...this.recent].sort((a, b) => a - b), mid = s.length >> 1
    return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
  }
}
