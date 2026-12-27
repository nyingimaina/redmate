// The real Lozza file we ship, run as a child process, through our own wrapper and grading.
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { createEngine, type Port } from './engine'
import { analyse } from './analyse'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }

ok(existsSync('public/engine/LICENCE'), 'the engine ships with its licence')
// The project is "type": "module"; under Node the engine needs to be read as a plain script.
const dir = mkdtempSync(join(tmpdir(), 'lozza-'))
copyFileSync('public/engine/lozza12_256.js', join(dir, 'lozza.cjs'))
const child = spawn(process.execPath, [join(dir, 'lozza.cjs')])
const port: Port = {
  post: (s) => { child.stdin.write(s + '\n') },
  listen: (onLine, onError) => { createInterface({ input: child.stdout }).on('line', onLine); child.on('error', onError) },
  close: () => { child.kill() },
}
const engine = createEngine(port)

const back = await engine.search('fen 6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 20000)
ok(back[0]?.pv[0] === 'd1d8' && 'mate' in back[0].score && back[0].score.mate === 1, 'finds mate in one')
ok(back.length === 3, 'ranks three lines')

const fools = await analyse({ moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'] }, engine, { nodes: 20000, sides: ['w'] })
ok(fools.moves[2]!.mark === 'blunder' && fools.turningPoints.includes(3), 'calls g4 the blunder')
ok(fools.moves[3]!.mark === 'positive', 'and praises the mate')
const queen = await analyse({ moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5e5', 'c6e5'] }, engine, { nodes: 20000, sides: ['w'] })
ok(queen.moves[4]!.mark === 'blunder' && queen.moves[4]!.better.length > 0, 'catches a thrown-away queen and offers better')

engine.close()
child.on('exit', () => rmSync(dir, { recursive: true, force: true }))
if (failed) process.exitCode = 1
else console.log('ENGINE TESTS PASSED')
