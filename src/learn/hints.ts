// Help in steps: what is under threat, then which piece. The move itself is the answer. Pure.
import { Chess, type Square } from 'chess.js'
import { NAME, VALUE } from '../review/exchange'

export function hint(fen: string, good: string, level: 1 | 2): string {
  const chess = new Chess(fen)
  if (level === 2) {
    const from = good.slice(0, 2) as Square
    return `Look for a move with your ${NAME[chess.get(from)!.type]} on ${from}.`
  }
  if (chess.inCheck()) return 'You are in check. Every way out is worth a look.'
  const me = chess.turn()
  const them = me === 'w' ? 'b' : 'w'
  const attacked = chess.board().flat()
    .filter((p) => p && p.color === me && p.type !== 'k' && chess.isAttacked(p.square, them))
    .sort((a, b) => VALUE[b!.type]! - VALUE[a!.type]!)
    .slice(0, 2)
    .map((p) => `your ${NAME[p!.type]} on ${p!.square}`)
  if (!attacked.length) return 'Nothing of yours is attacked. Look at your checks and captures.'
  const list = attacked.join(' and ')
  return `${list[0]!.toUpperCase()}${list.slice(1)} ${attacked.length > 1 ? 'are' : 'is'} attacked.`
}
