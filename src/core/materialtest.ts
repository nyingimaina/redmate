import { materialOf } from './material'
import type { BoardState, PlyEvent } from './types'

let fails = 0
const ok = (c: boolean, m: string) => { console.log((c ? 'ok  - ' : 'FAIL- ') + m); if (!c) fails++ }
const pc = (type: any, color: any) => ({ type, color, id: '' }) as any
const cap = (type: any, color: any) => ({ kind: 'ply', captured: { piece: pc(type, color), square: 'e4', finisherId: '0.0' } }) as unknown as PlyEvent

const full: BoardState = {}
const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r']
back.forEach((t, i) => { full['abcdefgh'[i] + '1'] = pc(t, 'w'); full['abcdefgh'[i] + '8'] = pc(t, 'b'); full['abcdefgh'[i] + '2'] = pc('p', 'w'); full['abcdefgh'[i] + '7'] = pc('p', 'b') })
let m = materialOf(full, [])
ok(m.points.w === 39 && m.points.b === 39, 'a full side is worth 39 points')
ok(m.lead === undefined && m.lost.w.length === 0, 'level material has no lead and nothing lost')

// White took a black knight and pawn; Black took a white pawn.
const b2 = { ...full }; delete b2.b8; delete b2.a7; delete b2.a2
m = materialOf(b2, [cap('n', 'b'), cap('p', 'b'), cap('p', 'w')])
ok(m.points.b === 35 && m.points.w === 38, 'points come from the board')
ok(m.lead?.side === 'w' && m.lead.points === 3, 'white leads by 3 (knight+pawn minus pawn)')
ok(m.lost.b.join('') === 'np' && m.lost.w.join('') === 'p', 'lost pieces are listed most valuable first')

// Promotion: a pawn becomes a queen; nothing was captured so nothing is "lost", and the board adds 8.
const promo = { ...full }; delete promo.a2; promo.a3 = pc('q', 'w') // a white pawn became a queen
m = materialOf(promo, [])
ok(m.lost.b.length === 0 && m.lead?.side === 'w' && m.lead.points === 8, 'a promotion is a lead of 8 with no phantom captures')
// ...and capturing the promoted queen counts as a queen taken.
m = materialOf(full, [cap('q', 'w')])
ok(m.lost.w[0] === 'q', 'a captured promoted piece is recorded as the piece it was')
if (fails) { console.log(fails + ' failed'); process.exit(1) }
console.log('MATERIAL TESTS PASSED')
