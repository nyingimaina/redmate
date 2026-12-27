// Builds public/puzzles.json from the Lichess puzzle database (CC0, https://database.lichess.org/#puzzles).
// Usage: tsx scripts/buildpuzzles.ts <lichess_db_puzzle.csv.zst> <path to the fzstd package>
import { createReadStream, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { escapeCheck, noStalemate, safeCapture, saveAttacked } from '../src/learn/makers'
import { pickRow } from '../src/learn/picker'
import type { Puzzle, Row } from '../src/learn/puzzles'

const PER_BAND = 40 // per skill, per 200 rating points
const HAND = 80 // per home-made skill

const [file, lib] = process.argv.slice(2)
if (!file || !lib) throw new Error('usage: buildpuzzles <csv.zst> <fzstd dir>')

async function main() {
  const { Decompress } = await import(pathToFileURL(resolve(lib!, 'esm/index.mjs')).href)
  const bands = new Map<string, Puzzle[]>()
  let rest = ''
  let rows = 0
  const decoder = new TextDecoder()
  const zstd = new Decompress((chunk: Uint8Array) => {
    const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n')
    rest = lines.pop()!
    for (const line of lines) {
      rows++
      // Cheap checks first; parsing a position for every row would take all day.
      const f = line.split(',')
      if (Number(f[5]) < 85 || Number(f[6]) < 2000 || Number(f[3]) >= 1800) continue
      const band = Math.floor(Number(f[3]) / 200)
      const tags = f[7] ?? ''
      if (!/backRankMate|mateIn1|fork|pin|skewer|discoveredAttack|trappedPiece|hangingPiece/.test(tags)) continue
      const key = `${/backRankMate|mateIn1|fork|pin|skewer|discoveredAttack|trappedPiece|hangingPiece/.exec(tags)![0]}:${band}`
      if ((bands.get(key)?.length ?? 0) >= PER_BAND * 2) continue
      const p = pickRow(line)
      if (!p) continue
      const slot = `${p.skill}:${band}`
      const list = bands.get(slot) ?? bands.set(slot, []).get(slot)!
      if (list.length < PER_BAND) list.push(p)
    }
  })
  for await (const chunk of createReadStream(file!)) zstd.push(chunk as Buffer)
  zstd.push(new Uint8Array(0), true)

  let seed = 20261227
  const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647)
  const made = [safeCapture(HAND, rnd), saveAttacked(HAND, rnd), escapeCheck(HAND, rnd), noStalemate(HAND, rnd)].flat()
  const all = [...bands.values()].flat().concat(made)
  const out: Row[] = all.map((p) => [p.id, p.skill, p.rating, p.fen, p.line.join(' ')])
  writeFileSync('public/puzzles.json', JSON.stringify(out))
  const count = new Map<string, number>()
  for (const p of all) count.set(p.skill, (count.get(p.skill) ?? 0) + 1)
  console.log(`read ${rows} rows, kept ${all.length}`, Object.fromEntries(count))
}
void main()
