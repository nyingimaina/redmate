// The parts of the UCI protocol the review needs. Pure.

export type Score = { cp: number } | { mate: number }
export interface Info { multipv: number; score: Score; pv: string[] }

/** A scored search line, or null for anything else. Scores are from the side to move. */
export function parseInfo(line: string): Info | null {
  const m = /^info .*?\bscore (cp|mate) (-?\d+)\b.*?\bpv (.+)$/.exec(line.trim())
  if (!m) return null
  const value = Number(m[2])
  return {
    multipv: Number(/\bmultipv (\d+)/.exec(line)?.[1] ?? 1),
    score: m[1] === 'cp' ? { cp: value } : { mate: value },
    pv: m[3]!.trim().split(/\s+/),
  }
}

export const parseBest = (line: string) => /^bestmove (\S+)/.exec(line.trim())?.[1] ?? null
