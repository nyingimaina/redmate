// Coverage test: every finisher the core can produce has a bespoke sound. (Rendering/levels are
// checked in a browser with an OfflineAudioContext; node has no Web Audio.)
import { ATTACK_BY_CLASS, DEATH } from '../core/finishers'
import { captureCues, moveCues, planCapture, planFinale } from '../presenters/choreo'
import type { BoardState } from '../core/types'
import { RECIPES } from './recipes'

const ok = (c: unknown, m: string) => { if (!c) { console.error('FAIL:', m); process.exit(1) } }
let n = 0
for (const cls of Object.values(ATTACK_BY_CLASS)) for (const v of cls) { ok(RECIPES[`atk:${v.id}`], `no sound for attack ${v.id}`); n++ }
for (const list of Object.values(DEATH)) for (const v of list) { ok(RECIPES[`death:${v.id}`], `no sound for death ${v.id}`); n++ }
ok(RECIPES.move, 'move sound')
ok(n === 27, 'expected 15 attacks + 12 deaths, got ' + n)
// No orphan recipes (a typo'd id would silently never play).
const known = new Set<string>(['move'])
for (const cls of Object.values(ATTACK_BY_CLASS)) for (const v of cls) known.add(`atk:${v.id}`)
for (const list of Object.values(DEATH)) for (const v of list) known.add(`death:${v.id}`)
for (const id of Object.keys(RECIPES)) ok(known.has(id), `orphan recipe ${id}`)
// Cue timing: attack at impact, death after the victim's delay; the quiet mode shortens it.
const full = captureCues(planCapture({ gore: 'full', victimScreenRow: 2 }), 'slash', 'scream')
ok(full[0]!.id === 'atk:slash' && full[0]!.at === 0 && full[1]!.id === 'death:scream' && full[1]!.at === 120, 'full cues')
ok(captureCues(planCapture({ gore: 'off', victimScreenRow: 2 }), 'slash', 'scream')[1]!.at === 0, 'off cues')
ok(moveCues()[0]!.id === 'move', 'move cue')
// Finale plan: who cheers, who wails, and what the banner says.
const army = (c: 'w' | 'b', n: number, board: BoardState) => { for (let i = 0; i < n; i++) board[`${c}${i}`] = { type: i === 0 ? 'k' : 'p', color: c } }
const bd: BoardState = {}; army('w', 12, bd); army('b', 3, bd)
const win = planFinale({ result: 'w', reason: 'checkmate', boardAfter: bd })
ok(win.winners.length === 12 && win.losers.length === 3 && win.title === 'CHECKMATE' && win.cue === 'gameover:w:12:3', 'white win plan: ' + JSON.stringify(win))
const loss = planFinale({ result: 'b', reason: 'checkmate', boardAfter: bd })
ok(loss.winners.length === 3 && loss.losers.length === 12 && loss.cue === 'gameover:b:12:3', 'black win swaps winners and losers')
const flaw: BoardState = {}; army('w', 16, flaw); army('b', 1, flaw)
ok(planFinale({ result: 'w', reason: 'checkmate', boardAfter: flaw }).title === 'FLAWLESS VICTORY', 'winning without losing a piece is a flawless victory')
const dr = planFinale({ result: 'draw', reason: 'stalemate', boardAfter: bd })
ok(dr.winners.length === 0 && dr.losers.length === 0 && dr.title === 'STALEMATE', 'a draw has neither cheer nor wail')
ok(planFinale({ result: 'draw', reason: 'draw', boardAfter: bd }).title === 'DRAW', 'draw title')
console.log('AUDIO TESTS PASSED (' + n + ' finisher sounds)')
