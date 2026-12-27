// Asks the engine about every answer in public/puzzles.json and drops what it does not bear out.
// Usage: tsx scripts/checkpuzzles.ts <lozza file runnable by node> [nodes]
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { Chess } from 'chess.js'
import { parsePool, toRow, type Puzzle } from '../src/learn/puzzles'
import { isRival, judge, type Scored } from '../src/learn/verify'
import { createEngine, type Engine, type Port } from '../src/review/engine'
import { split } from '../src/review/position'
import type { Score } from '../src/review/uci'

const [file, budget] = process.argv.slice(2)
if (!file) throw new Error('usage: checkpuzzles <lozza.js> [nodes]')
const NODES = Number(budget) || 100_000
const DEEPER = NODES * 20 // a second look before anything is thrown away

function start(): Engine {
  const child = spawn(process.execPath, [file!])
  let rest = ''
  const port: Port = {
    post: (c) => { child.stdin.write(c + '\n') },
    listen: (onLine, onError) => {
      child.stdout.on('data', (d) => {
        const lines = (rest + d).split('\n')
        rest = lines.pop()!
        for (const l of lines) onLine(l)
      })
      child.on('error', onError)
    },
    close: () => { child.kill() },
  }
  return createEngine(port)
}

/** The score of one move, for the side making it. */
async function score(engine: Engine, fen: string, uci: string, nodes: number): Promise<Score> {
  const chess = new Chess(fen)
  chess.move(split(uci))
  if (chess.isCheckmate()) return { mate: 1 }
  if (chess.isGameOver()) return { cp: 0 }
  const s = (await engine.search(`fen ${chess.fen()}`, nodes))[0]!.score
  return 'cp' in s ? { cp: -s.cp } : { mate: s.mate > 0 ? -s.mate : 1 - s.mate }
}

/** The accepted first moves that survive, or none. Later moves of the solution must hold up too. */
async function check(engine: Engine, p: Puzzle, nodes: number): Promise<string[]> {
  const chess = new Chess(p.fen)
  let first: string[] = []
  for (let i = 0; i < p.line.length; i += 2) {
    const fen = chess.fen()
    const good = i === 0 ? p.good : [p.line[i]!]
    const lines = await engine.search(`fen ${fen}`, nodes)
    const found: Scored[] = lines.map((l) => ({ uci: l.pv[0]!, score: l.score }))
    const listed: Scored[] = []
    for (const uci of good) listed.push(found.find((f) => f.uci === uci) ?? { uci, score: await score(engine, fen, uci, nodes) })
    const { keep } = judge(listed, found.filter((f) => !good.includes(f.uci) && isRival(p, fen, f.uci)))
    if (!keep.length || (i > 0 && keep[0] !== p.line[i])) return []
    if (i === 0) first = keep
    for (const uci of [p.line[i]!, p.line[i + 1]]) if (uci) chess.move(split(uci))
  }
  return first
}

async function main() {
  const pool = parsePool(readFileSync('public/puzzles.json', 'utf8'))
  const kept: (Puzzle | undefined)[] = []
  let next = 0
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 2) }, async () => {
    const engine = start()
    for (let i = next++; i < pool.length; i = next++) {
      const p = pool[i]!
      let keep = await check(engine, p, NODES)
      if (keep.length < p.good.length) keep = await check(engine, p, DEEPER)
      if (keep.length) kept[i] = { ...p, good: keep, line: [keep.includes(p.line[0]!) ? p.line[0]! : keep[0]!, ...p.line.slice(1)] }
      if (i % 200 === 0) console.log(`${i} of ${pool.length}`)
    }
    engine.close()
  }))
  const out = kept.filter(Boolean) as Puzzle[]
  writeFileSync('public/puzzles.json', JSON.stringify(out.map(toRow)))
  const tally = (list: Puzzle[]) => list.reduce((m, p) => m.set(p.skill, (m.get(p.skill) ?? 0) + 1), new Map<string, number>())
  const after = tally(out)
  for (const [skill, n] of tally(pool)) console.log(`${skill}: kept ${after.get(skill) ?? 0} of ${n}`)
}
void main()
