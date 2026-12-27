// One worked position for each lesson, shown before the drills.
import { Chess } from 'chess.js'
import { boardOf } from '../core/game'
import { split } from '../review/position'
import type { SkillId } from './skills'
import type { PracticeBoard } from './practice'

export interface Example { fen: string; move: string; caption: string }

export const EXAMPLES: Record<SkillId, Example> = {
  hanging: { fen: '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', move: 'd1d5', caption: 'The knight has no defender. The rook takes it and nothing can take back.' },
  safeCapture: { fen: '4k3/8/4p3/3r4/n7/8/8/3QK3 w - - 0 1', move: 'd1a4', caption: 'Two captures. The rook is defended by a pawn, so taking it costs the queen. The knight is free.' },
  defend: { fen: '4k3/8/8/4p3/3N4/8/8/4K3 w - - 0 1', move: 'd4f5', caption: 'The pawn attacks your knight. Move it to a square nothing covers.' },
  mate1: { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', move: 'h5f7', caption: 'The queen takes on f7 with the bishop behind her. The king cannot take back or run.' },
  escapeCheck: { fen: '4k3/8/8/8/4r3/2N5/8/4K3 w - - 0 1', move: 'c3e4', caption: 'You are in check. Stepping aside works, but taking the rook wins it.' },
  backRank: { fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', move: 'd1d8', caption: 'The king is shut in by its own pawns, so one check along the back rank is mate.' },
  stalemate: { fen: '7k/8/5KQ1/8/8/8/8/8 w - - 0 1', move: 'g6g7', caption: 'This is mate. Moving the queen to f7 instead leaves no move and no check: a draw.' },
  fork: { fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', move: 'd5c7', caption: 'The knight checks the king and attacks the rook. The king moves and the rook falls.' },
  pin: { fen: '4k3/8/2n5/8/8/8/4B3/4K3 w - - 0 1', move: 'e2b5', caption: 'The bishop lines up with the king behind the knight. The knight may not move.' },
  skewer: { fen: '4q3/4k3/8/8/8/8/8/R5K1 w - - 0 1', move: 'a1e1', caption: 'The rook checks the king with the queen behind it. The king moves and the queen is yours.' },
  discovered: { fen: '4q1k1/7p/8/8/4B3/8/8/4R1K1 w - - 0 1', move: 'e4h7', caption: 'The bishop takes with check and uncovers the rook, which now attacks the queen.' },
  trapped: { fen: '4k3/8/8/8/8/8/bPP5/2K5 w - - 0 1', move: 'b2b3', caption: 'The pawn shuts the door. The bishop has no safe square, and your king takes it next.' },
}

/** The position with the move marked, and a button that plays it and takes it back. */
export function showExample(skill: SkillId, board: PracticeBoard, into: HTMLElement) {
  const { fen, move, caption } = EXAMPLES[skill]
  const { from, to } = split(move)
  const before = new Chess(fen)
  const after = new Chess(fen)
  after.move(split(move))
  board.orient(before.turn())
  const show = (position: Chess) => board.review({ board: boardOf(position), from, to })
  show(before)
  const words = document.createElement('p')
  words.textContent = caption
  const toggle = document.createElement('button')
  toggle.type = 'button'
  let played = false
  const label = () => { toggle.textContent = played ? 'Show it again' : 'Play the move' }
  toggle.addEventListener('click', () => {
    played = !played
    show(played ? after : before)
    label()
  })
  label()
  into.append(words, toggle)
}
