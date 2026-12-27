// Prints a few puzzles of each skill as boards, for reading by eye. Usage: tsx scripts/samplepuzzles.ts [count] [skill]
import { readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { parsePool } from '../src/learn/puzzles'
import { SKILLS } from '../src/learn/skills'
import { split } from '../src/review/position'

const count = Number(process.argv[2]) || 3
const pool = parsePool(readFileSync('public/puzzles.json', 'utf8'))
for (const s of SKILLS.filter((s) => !process.argv[3] || s.id === process.argv[3])) {
  const mine = pool.filter((p) => p.skill === s.id).sort((a, b) => a.rating - b.rating)
  console.log(`\n=== ${s.id} (${mine.length}): ${s.question}`)
  // The easiest are what a new player meets first, then a spread.
  for (let i = 0; i < count; i++) {
    const p = mine[Math.floor((i * mine.length) / count)]!
    const chess = new Chess(p.fen)
    const rows = chess.board().map((r) => r.map((q) => (q ? (q.color === 'w' ? q.type.toUpperCase() : q.type) : '.')).join('')).join('/')
    const line = p.line.map((u) => chess.move(split(u)).san).join(' ')
    const also = p.good.slice(1).map((u) => new Chess(p.fen).move(split(u)).san)
    console.log(`${p.rating} ${p.fen.split(' ')[1]} ${rows}  ${line}${also.length ? `  (also ${also.join(' ')})` : ''}`)
  }
}
