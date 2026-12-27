// The book, from first moves to club player. Plain words, one idea at a time, then the board.
import { Chess } from 'chess.js'
import { gain } from '../review/exchange'
import type { SkillId } from './skills'

export interface TextPage { kind: 'text'; title: string; words: string[]; fen?: string }
export interface TryPage {
  kind: 'try'
  fen: string
  ask: string
  praise: string
  miss: string
  /** The accepted moves, or the rule that decides them. */
  good?: string[]
  rule?: 'safe' | 'mate' | 'mate2' | 'stopmate'
}
export interface PuzzlePage { kind: 'puzzles'; skill: SkillId; count: number }
export interface ChallengePage { kind: 'challenge'; fen: string; words: string }
export type Page = TextPage | TryPage | PuzzlePage | ChallengePage
export interface Chapter { id: string; title: string; pages: Page[] }

const after = (fen: string, san: string) => { const c = new Chess(fen); c.move(san); return c }
const mates = (chess: Chess) => chess.moves().filter((m) => m.endsWith('#'))
/** Some move here forces mate next turn, whatever the reply. */
const matesInTwo = (chess: Chess) => chess.moves().some((m) => { const c = after(chess.fen(), m); return !c.isGameOver() && c.moves().every((r) => mates(after(c.fen(), r)).length) })
/** Nothing can be taken at a profit, and there is no mate to fear. */
const quiet = (chess: Chess) => !mates(chess).length && chess.moves({ verbose: true }).every((m) => !m.captured || gain(chess.fen(), m.to) === 0)

export function goodOf(page: TryPage): string[] {
  if (page.good) return page.good
  const moves = new Chess(page.fen).moves()
  if (page.rule === 'mate') return mates(new Chess(page.fen))
  if (page.rule === 'mate2') return moves.filter((m) => { const c = after(page.fen, m); return !c.isGameOver() && c.moves().every((r) => mates(after(c.fen(), r)).length) })
  const safe = moves.filter((m) => quiet(after(page.fen, m)))
  return page.rule === 'stopmate' ? safe.filter((m) => !matesInTwo(after(page.fen, m))) : safe
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'pieces', title: 'Stop losing pieces',
    pages: [
      { kind: 'text', title: 'The bishop you forgot', words: [
        'Twenty good moves. Your knights are out, your king is tucked away, you are starting to enjoy yourself. Then a bishop from the far corner takes your rook.',
        'Most games between new players are decided this way. Not by clever plans: by a piece left where it could be taken.',
        'The cure is a habit, and it is the most valuable one in this book.',
      ] },
      { kind: 'text', title: 'Count the guards', fen: '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', words: [
        'A piece is guarded if something of the same colour could take back on its square. Look at this knight. Who would take back if the rook captured it? Nobody.',
        'An unguarded piece is free. Before you do anything clever, look for free pieces.',
      ] },
      { kind: 'try', fen: '4k3/8/8/1b6/8/8/8/1R2K3 w - - 0 1', ask: 'Something of Black\u2019s has no guard. Take it.', good: ['Rxb5'], praise: 'A whole bishop, for nothing. Take these every time you see them.', miss: 'The bishop on b5 was free, and the rook looks straight at it.' },
      { kind: 'try', fen: '4k3/8/2p5/1n3b2/8/8/8/1R2KR2 w - - 0 1', ask: 'Two captures. Only one of them is free.', good: ['Rxf5'], praise: 'The bishop had no guard. The knight did: the pawn on c6.', miss: 'Check each target for a guard before you touch it. One of them is defended by a pawn.' },
      { kind: 'text', title: 'Cheap takes dear', words: [
        'Pieces have rough prices. A pawn is 1, a knight or bishop 3, a rook 5, the queen 9.',
        'So a guarded piece can still be worth taking, if what you take is worth more than what you give. And a free-looking capture can be a disaster if you use your queen and they take back.',
      ] },
      { kind: 'try', fen: '4k3/8/4p3/3r4/8/2N5/8/3QK3 w - - 0 1', ask: 'The rook is guarded. Win material anyway.', good: ['Nxd5'], praise: 'You gave a knight (3) for a rook (5). Had the queen taken, you would have given 9 for 5.', miss: 'Think about what gets taken back. The cheapest attacker is usually the right one.' },
      { kind: 'text', title: 'Now look after your own', words: [
        'Everything you just did to Black, Black wants to do to you.',
        'So after every move your opponent makes, ask one question before any other: what does that move attack?',
        'If something of yours is under fire from a cheaper piece, move it, or make sure the trade is fair.',
      ] },
      { kind: 'try', fen: '4k3/8/8/8/7b/8/5R2/6K1 w - - 0 1', ask: 'The bishop is attacking your rook. Keep it.', rule: 'safe', praise: 'The rook lives. A rook is worth more than a bishop, so guarding it would not have been enough.', miss: 'The rook can still be taken. Guarding it does not help when a cheaper piece is the attacker: move it somewhere safe.' },
      { kind: 'text', title: 'Before you let go', words: [
        'Three questions, every move. What did their last move attack? Is anything of theirs free? Once my piece lands, what can take it?',
        'It will feel slow for a week. After that it happens by itself, and you will wonder how you ever played without it.',
      ] },
      { kind: 'puzzles', skill: 'safeCapture', count: 2 },
      { kind: 'puzzles', skill: 'defend', count: 2 },
      { kind: 'challenge', fen: '4k3/pppp4/8/8/8/8/PPPP4/1N2KB2 w - - 0 1', words: 'You are a knight and a bishop up. Win the game without giving either one back.' },
    ],
  },
  {
    id: 'finish', title: 'See the finish',
    pages: [
      { kind: 'text', title: 'The only thing that matters', words: [
        'You can be a queen down and win. You can be a queen up and draw. Chess does not count points at the end. It asks one question: is the king caught?',
        'Caught means three things at once. The king is attacked, it cannot step away, and nothing can block or capture the attacker.',
      ] },
      { kind: 'try', fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1', ask: 'Black\u2019s king feels safe behind those pawns. Show why it is not.', rule: 'mate', praise: 'The pawns that protected the king became its cage. This is the back-rank mate, and it wins thousands of games a day.', miss: 'Look at where the king can go. Its own pawns take up every square in front.' },
      { kind: 'try', fen: '6k1/5p1p/6pQ/8/8/8/1B6/6K1 w - - 0 1', ask: 'Two pieces working together. Mate in one.', rule: 'mate', praise: 'The bishop at the far end of the board holds the queen\u2019s hand. Long diagonals are easy to forget.', miss: 'The queen needs a friend to guard her when she steps next to the king. Find the friend first.' },
      { kind: 'text', title: 'Getting out of check', words: [
        'When your king is attacked you have three ways out: step aside, put something in the way, or take the attacker.',
        'All three may be legal. They are almost never equally good.',
      ] },
      { kind: 'try', fen: '4r2k/8/8/8/8/8/8/3QK3 w - - 0 1', ask: 'You are in check. Get out without giving anything away.', good: ['Kf1', 'Kf2'], praise: 'A quiet step, and you keep your queen.', miss: 'Your queen must not end up in the rook\u2019s line, either in front of the king or behind it.' },
      { kind: 'text', title: 'The cruellest draw', words: [
        'If a player has no legal move and is not in check, the game is drawn. It is called stalemate, and it has rescued many a hopeless position.',
        'When you are far ahead, look at their king before every move. Make sure it can still breathe, unless the move is mate.',
      ] },
      { kind: 'try', fen: '7k/8/5K2/8/8/8/6Q1/8 w - - 0 1', ask: 'Mate in one. One natural-looking move only draws.', rule: 'mate', praise: 'Check and no escape. Had the queen stopped on g6, Black would have had no move and no check: a draw.', miss: 'It has to be check. Taking away squares without giving check throws the win away.' },
      { kind: 'puzzles', skill: 'mate1', count: 4 },
      { kind: 'challenge', fen: '4k3/8/8/8/8/8/8/3QK3 w - - 0 1', words: 'King and queen against a lone king. Mate it, and do not stalemate it. Walk your own king up to help.' },
    ],
  },
  {
    id: 'tactics', title: 'Two threats at once',
    pages: [
      { kind: 'text', title: 'One move, two problems', words: [
        'A good opponent will see one threat. The trick, and it really is the whole trick, is to make two.',
        'Chess players have names for the ways of doing it: the fork, the pin, the skewer, the discovered attack. Learn the shapes and you will start to see them before they exist.',
      ] },
      { kind: 'try', fen: '4k3/8/2n1b3/8/2PP4/8/8/4K3 w - - 0 1', ask: 'Fork two pieces with the smallest thing you own.', good: ['d5'], praise: 'A pawn attacks a knight and a bishop together. Only one can run.', miss: 'A pawn attacks diagonally. Where would one stand to touch both black pieces?' },
      { kind: 'try', fen: '4k3/4q3/8/8/8/8/PP3K2/R7 w - - 0 1', ask: 'The queen is standing in front of her king. Make her regret it.', good: ['Re1'], praise: 'A pin. The queen cannot step off the line. The best she can do is take the rook, and your king takes back: a queen for a rook.', miss: 'Look at the line that runs through both the queen and the king.' },
      { kind: 'try', fen: '8/2k3q1/8/8/8/8/8/R6K w - - 0 1', ask: 'King and queen share a rank. Use it.', good: ['Ra7+'], praise: 'A skewer: the pin turned round. The king must move, and the queen behind it falls.', miss: 'Check the king along the line the queen is standing on.' },
      { kind: 'try', fen: '3q2k1/5ppp/8/8/8/3B4/8/3R2K1 w - - 0 1', ask: 'Your bishop is blocking your rook. Move it with a bang.', good: ['Bxh7+'], praise: 'A discovered attack. Black has to answer the check, and the rook takes the queen next move.', miss: 'Move the bishop so that Black must deal with it first. Checks are the move that cannot be ignored.' },
      { kind: 'text', title: 'How to find them', words: [
        'Do not hunt for forks. Hunt for targets: kings in the open, pieces with no guard, two valuable things on one line or a knight\u2019s jump apart.',
        'Then ask which of your pieces could reach the square that touches both.',
      ] },
      { kind: 'puzzles', skill: 'fork', count: 2 },
      { kind: 'puzzles', skill: 'pin', count: 1 },
      { kind: 'puzzles', skill: 'skewer', count: 1 },
      { kind: 'challenge', fen: 'r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQ1RK1 w - - 0 6', words: 'A normal, level position. Play it through and look for two threats at once on every move.' },
    ],
  },
  {
    id: 'ahead', title: 'Look one move further',
    pages: [
      { kind: 'text', title: 'Their turn, too', words: [
        'So far you have asked what you can do. From here on, ask what they will do about it, and what they want for themselves.',
        'The strongest players do not see twenty moves ahead. They see the other person\u2019s next move, every time.',
      ] },
      { kind: 'try', fen: '3r2k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 1', ask: 'Black is threatening something. Find it, then stop it.', rule: 'stopmate', praise: 'The rook on d8 wanted d1 and mate. You saw it first.', miss: 'Imagine it were Black\u2019s turn again. What would the rook on d8 do?' },
      { kind: 'text', title: 'Remove the guard', words: [
        'Sometimes a piece is defended by exactly one other. Take away the defender and the piece it was holding up falls.',
      ] },
      { kind: 'try', fen: '6k1/1p6/2n5/1B2b3/8/8/5PPP/4R1K1 w - - 0 1', ask: 'Your rook eyes the bishop, but a knight guards it. Deal with the knight.', good: ['Bxc6'], praise: 'Now Black can take back, or save the bishop, but not both.', miss: 'Taking the guarded bishop loses the exchange. What is guarding it?' },
      { kind: 'try', fen: '3r2k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1', ask: 'Mate in two. Do not be shy about giving up a rook.', rule: 'mate2', praise: 'Black has to take, and your second rook mates. Forcing moves let you see the future, because the reply is chosen for them.', miss: 'Start with a check. When every reply is forced, two moves ahead is not hard.' },
      { kind: 'text', title: 'Checks, captures, threats', words: [
        'When you do not know where to look, go through them in that order: every check, then every capture, then every threat. Yours and theirs.',
        'These are the moves that force an answer, so they are the ones you can calculate.',
      ] },
      { kind: 'puzzles', skill: 'backRank', count: 2 },
      { kind: 'puzzles', skill: 'discovered', count: 2 },
      { kind: 'challenge', fen: 'r2q1rk1/ppp2ppp/2np1n2/2b1p1B1/2B1P1b1/2NP1N2/PPP2PPP/R2Q1RK1 w - - 0 8', words: 'A crowded middlegame. Before each move, say what Black would do if it were their turn.' },
    ],
  },
  {
    id: 'habits', title: 'Start well',
    pages: [
      { kind: 'text', title: 'Why the first ten moves matter', words: [
        'You do not need to memorise openings. You need four habits, and they will carry you a long way.',
        'Claim some of the centre. Bring out knights and bishops. Get the king to safety. Do not send the queen out alone to be chased.',
      ] },
      { kind: 'try', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ask: 'Make a first move that claims the centre or aims at it.', good: ['e4', 'd4', 'c4', 'Nf3', 'Nc3', 'e3', 'd3'], praise: 'The four centre squares are the high ground. From there your pieces reach everywhere.', miss: 'Moves on the edge do very little. Think about the four squares in the middle.' },
      { kind: 'try', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', ask: 'Bring a new piece into the game.', good: ['Nf3', 'Nc3', 'Bc4'], praise: 'A knight or bishop off the back row, pointing at the middle. Two or three more like that and you have an army.', miss: 'Pick a knight or a bishop, and give it a square that looks at the centre.' },
      { kind: 'try', fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 1 5', ask: 'Your pieces are out. Put the king somewhere safe.', good: ['O-O'], praise: 'Castling hides the king and wakes a rook in one move.', miss: 'There is a move that moves two pieces at once.' },
      { kind: 'try', fen: 'rnbqkbnr/pppp1ppp/8/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2', ask: 'Playing Black: the queen has come out early and attacks your pawn. Defend it without stepping into trouble.', good: ['Nc6', 'd6', 'Qe7', 'Qf6'], praise: 'The pawn is guarded, and you will gain time later by attacking that queen.', miss: 'Guard the pawn on e5, ideally by bringing a piece out at the same time. Keep an eye on f7.' },
      { kind: 'puzzles', skill: 'hanging', count: 3 },
      { kind: 'challenge', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', words: 'A whole game. For the first ten moves, follow the four habits and nothing else.' },
    ],
  },
  {
    id: 'endings', title: 'Finish what you started',
    pages: [
      { kind: 'text', title: 'Where games are won', words: [
        'When the pieces come off, the king stops hiding. In the ending it is one of your best fighters, so march it up the board.',
        'A few positions are worth knowing by heart. They turn an extra pawn into a win.',
      ] },
      { kind: 'try', fen: '4k3/8/4K3/8/8/8/8/7Q w - - 0 1', ask: 'The kings face each other. Finish it with the queen.', rule: 'mate', praise: 'Your king takes away the squares in front, the queen takes the rest.', miss: 'Your king already covers the row in front of Black\u2019s. Where can the queen check along the back?' },
      { kind: 'try', fen: '4k3/8/4K3/8/8/8/8/7R w - - 0 1', ask: 'Same shape, only a rook. It is enough.', rule: 'mate', praise: 'This is how king and rook mate: kings face to face, rook on the edge.', miss: 'Check along the back row while your king holds the row in front.' },
      { kind: 'text', title: 'Can he catch it?', words: [
        'A passed pawn runs. Can their king catch it? Draw an imaginary square from the pawn to the last row. If the king cannot step into that square, the pawn queens. No counting needed.',
      ] },
      { kind: 'try', fen: '8/8/8/8/1P6/6k1/8/K7 w - - 0 1', ask: 'Black\u2019s king is too far away. Prove it.', good: ['b5'], praise: 'Each step shrinks the square, and the king is still outside it.', miss: 'Your king cannot help from there, and does not need to. Run.' },
      { kind: 'try', fen: '8/4k3/8/8/4K3/8/4P3/8 w - - 0 1', ask: 'King and pawn against king. The pawn can wait. Lead with the king.', good: ['Kd5', 'Ke5', 'Kf5'], praise: 'The king goes first and clears the road. Pushing the pawn too soon only lets Black block it.', miss: 'Not the pawn yet. Get your king two rows ahead of it if you can.' },
      { kind: 'text', title: 'The bridge', words: [
        'Rook endings come up more than any other. The one to learn first is the Lucena position, where the rook builds a shelter for its own king.',
        'You will find it in the Stories shelf, with the whole manoeuvre one move at a time.',
      ] },
      { kind: 'puzzles', skill: 'trapped', count: 2 },
      { kind: 'challenge', fen: '4k3/8/8/8/8/8/8/4K2R w - - 0 1', words: 'King and rook against king. The last exam: push the king to the edge, then mate.' },
    ],
  },
]
