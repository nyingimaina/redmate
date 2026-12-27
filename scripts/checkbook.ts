// Asks the engine about every board in the book. Prints its choice beside the accepted moves.
// Usage: tsx scripts/checkbook.ts <lozza file runnable by node> [nodes]
import { spawn } from 'node:child_process'
import { Chess } from 'chess.js'
import { CHAPTERS, goodOf } from '../src/learn/chapters'
import { createEngine, type Port } from '../src/review/engine'
import { split } from '../src/review/position'

const [file, budget] = process.argv.slice(2)
if (!file) throw new Error('usage: checkbook <lozza.js> [nodes]')
const nodes = Number(budget) || 1_000_000

const child = spawn(process.execPath, [file])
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
const engine = createEngine(port)
const say = (s: { cp: number } | { mate: number }) => ('cp' in s ? `${(s.cp / 100).toFixed(1)}` : `#${s.mate}`)

/** The score of one move, for the side making it. */
async function score(fen: string, san: string) {
  const chess = new Chess(fen)
  chess.move(san)
  if (chess.isCheckmate()) return 'mate'
  if (chess.isGameOver()) return 'draw'
  const s = (await engine.search(`fen ${chess.fen()}`, nodes))[0]!.score
  return say('cp' in s ? { cp: -s.cp } : { mate: -s.mate })
}

async function main() {
  for (const [n, c] of CHAPTERS.entries()) {
    for (const [i, p] of c.pages.entries()) {
      if (p.kind !== 'try' && p.kind !== 'challenge') continue
      const best = (await engine.search(`fen ${p.fen}`, nodes))[0]!
      const san = new Chess(p.fen).move(split(best.pv[0]!)).san
      const head = `ch${n + 1} p${i + 1} best ${san} ${say(best.score)}`
      if (p.kind === 'challenge') console.log(`${head} (challenge)`)
      else {
        const mine: string[] = []
        for (const m of goodOf(p)) mine.push(`${m}=${await score(p.fen, m)}`)
        console.log(`${head} | ${mine.join(' ')}`)
      }
    }
  }
  engine.close()
}
void main()
