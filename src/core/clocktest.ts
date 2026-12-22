import { ChessClock, formatClock, parseControl } from './clock'
import { Game } from './game'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }

let t = 0
const clock = new ChessClock(parseControl('3+2')!, () => t)
ok(clock.remaining('w') === 180_000 && parseControl('') === undefined && parseControl('7+7') === undefined, 'presets parse; unknown ones mean untimed')
clock.start('w'); t += 5000
ok(clock.remaining('w') === 175_000 && clock.remaining('b') === 180_000, 'only the side to move loses time')
clock.moved('w'); t += 9000
ok(clock.remaining('w') === 177_000, 'increment added, and time is halted between turns')
ok(formatClock(177_000) === '2:57' && formatClock(9_450) === '9.4', 'clock text')

// A side that sits on its move loses on time.
const idle = { init() {}, setPosition() {}, async play() {}, skip() {}, setStatus() {}, pickMove: () => new Promise<never>(() => {}) }
let first = true
const mover = { ...idle, pickMove: (legal: { from: string; to: string }[]) => (first ? ((first = false), Promise.resolve(legal[0]!)) : new Promise<never>(() => {})) }
const game = new Game({ seats: { w: 'local', b: 'local' }, presenter: mover, clock: new ChessClock({ base: 60, inc: 0 }) })
const end = await game.run()
ok(end?.kind === 'gameover' && end.reason === 'time' && end.result === 'w', 'the flag falls on the side that did not move')
if (failed) process.exit(1)
console.log('CLOCK TESTS PASSED')
