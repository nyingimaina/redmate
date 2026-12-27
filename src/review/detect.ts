// Common mistakes, recognised from the position, the move and the engine's line. Pure.
// A detector speaks only when the grade shows a real loss and the line bears it out.
import { Chess, type Square } from 'chess.js'
import { gain, NAME, VALUE } from './exchange'
import type { Explanation } from './explain'
import type { Mark } from './grade'
import { split } from './position'

export interface Seen {
  /** The position before the move. */
  fen: string
  uci: string
  /** The engine's line after the move, opponent first. */
  reply: string[]
  /** The engine's best line instead of the move. */
  best: string[]
  mark: Mark
}

/** Play a line as far as it is legal. */
function follow(fen: string, line: string[]) {
  const chess = new Chess(fen)
  const played = []
  for (const uci of line) {
    const move = chess.moves({ verbose: true }).find((m) => m.lan === uci)
    if (!move) break
    chess.move(move.san)
    played.push(move)
  }
  return { chess, played }
}

export function detect(s: Seen): Explanation | undefined {
  if (s.mark === 'neutral' || s.mark === 'positive') return
  const before = new Chess(s.fen)
  const me = before.turn()
  const moved = follow(s.fen, [s.uci])
  const move = moved.played[0]
  if (!move) return
  const after = moved.chess.fen()

  if (moved.chess.isStalemate()) {
    const lead = moved.chess.board().flat().reduce((n, p) => n + (p ? VALUE[p.type]! * (p.color === me ? 1 : -1) : 0), 0)
    if (lead >= 3) return { kind: 'stalemate', what: `${move.san} leaves your opponent with no legal move: a draw.` }
    return
  }

  const punished = follow(after, s.reply)
  if (punished.chess.isCheckmate() && punished.chess.turn() === me) {
    return { kind: 'mateAllowed', what: `After ${move.san} you can be mated: ${punished.played.map((m) => m.san).join(' ')}.` }
  }

  const better = follow(s.fen, s.best)
  if (better.chess.isCheckmate() && better.chess.turn() !== me && s.best[0] !== s.uci) {
    return { kind: 'mateMissed', what: `There was a forced mate: ${better.played.map((m) => m.san).join(' ')}.` }
  }

  const answer = punished.played[0]
  if (answer) {
    const forked = fork(punished.played, me)
    if (forked) return forked
    if (answer.captured && answer.captured !== 'k') {
      // What they take there, less what your move itself had just won.
      const net = gain(after, answer.to) - (move.captured && answer.to === move.to ? VALUE[move.captured]! : 0)
      if (net >= 1) {
        const piece = `Your ${NAME[answer.captured]} on ${answer.to}`
        const takenBack = follow(after, [answer.lan]).chess.moves({ verbose: true }).some((m) => m.to === answer.to)
        return takenBack
          ? { kind: 'exchange', what: `${piece} can be taken by the ${NAME[answer.piece]}, and the trade goes against you.` }
          : { kind: 'hanging', what: `${piece} can be taken by the ${NAME[answer.piece]} and nothing can take back.` }
      }
    }
  }

  const free = better.played[0]
  if (free?.captured && s.best[0] !== s.uci) {
    const won = gain(s.fen, free.to)
    if (won >= 3 && won > (move.captured ? VALUE[move.captured]! : 0)) {
      return { kind: 'missedPiece', what: `${free.san} would have won the ${NAME[free.captured]} on ${free.to}.` }
    }
  }
}

/** Their first move attacks two things worth having, and their next one takes one of them. */
function fork(played: ReturnType<typeof follow>['played'], me: 'w' | 'b'): Explanation | undefined {
  const [first, , second] = played
  if (!first || !second?.captured || second.from !== first.to) return
  const board = new Chess(first.after)
  const worth = VALUE[first.promotion ?? first.piece]!
  const targets = board.board().flat().filter((p) => {
    if (!p || p.color !== me) return false
    if (!board.attackers(p.square as Square, first.color).includes(first.to)) return false
    return p.type === 'k' || VALUE[p.type]! > worth || !board.isAttacked(p.square as Square, me)
  })
  if (targets.length < 2 || !targets.some((t) => t!.square === second.to)) return
  const named = targets.map((t) => `your ${NAME[t!.type]} on ${t!.square}`)
  return { kind: 'fork', what: `${first.san} attacks ${named.slice(0, -1).join(', ')} and ${named.at(-1)} at once.` }
}
