import { previewScene, matingSquare, sceneFor, timing, worldAt, realAt, duration, cues, tipped, tossed, type Style } from './script'
import type { GameEvent } from '../core/types'

let failed = 0
const ok = (cond: boolean, name: string) => { console.log(`${cond ? 'ok ' : 'FAIL'} - ${name}`); if (!cond) failed++ }

for (let i = 0; i < 5; i++) {
  const s = previewScene(i)
  ok(matingSquare(s.board, 'b', s.attacker) === s.attacker, `the ${s.style} preview really does attack the king`)
}
const over = (result: 'w' | 'b' | 'draw', reason: string): GameEvent[] => [{ kind: 'gameover', result, reason, boardAfter: previewScene(1).board }]
ok(sceneFor(over('w', 'checkmate'))?.style === 'rook', 'the mating piece decides the finish')
ok(sceneFor(over('w', 'resignation'))?.style === 'yield' && !sceneFor(over('w', 'time'))?.attacker, 'no blow for a king who gives up or runs out of time')
ok(sceneFor(over('draw', 'stalemate'))?.title === 'Stalemate', 'a draw is named')
const ply = { kind: 'ply', from: 'a1', to: 'a8', captured: { piece: { type: 'n', color: 'b' }, square: 'a8' } } as unknown as GameEvent
const live = sceneFor([ply, ...over('w', 'checkmate')], true)
ok(live?.move?.from === 'a1' && live.move.taken?.type === 'n', 'a live finish knows the move it has to make, and what it takes')
ok(sceneFor([ply, ...over('w', 'checkmate')])?.move === undefined, 'a replayed finish starts from the final position')
ok(cues('rook', true).some((c) => c.kind === 'tap') && !cues('rook', true).some((c) => c.kind === 'lift'), 'the move is heard being set down')
ok(sceneFor([]) === undefined, 'nothing until the game is over')

const styles: Style[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'yield', 'draw']
ok(styles.every((s) => Math.abs(worldAt(s, realAt(s, timing(s).hit + 700)) - timing(s).hit - 700) < 1e-6), 'slow motion maps both ways')
ok(styles.every((s) => duration(s) < 8000), 'every finish is over within eight seconds')
ok(styles.every((s) => cues(s).every((c) => c.t >= 0 && c.t <= duration(s))), 'sounds fall inside the film')
ok(tipped(0, 1) < 0.05 && tipped(3, 1) > 1.4 && tipped(0.4, 1) < tipped(0.6, 1), 'a pushed piece falls and stays down')
ok(tossed(0.1, 0.5, 3, 0).y > 0.5 && tossed(5, 0.5, 3, 0).down, 'a thrown piece comes to rest')
if (failed) process.exit(1)
console.log('SCENE TESTS PASSED')
