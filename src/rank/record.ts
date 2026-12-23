// The evidence of one ranked game, checkable by anyone holding it. See docs/leaderboards.md.
import { Chess } from 'chess.js'
import { digest, signedBy, type Player } from './keys'

export interface Seat { id: string; name?: string; /** Which ranked game this is for them, counting from 1. */ number: number }
export interface Opening { white: Seat; black: Seat; tc: string; at: number; nonce: string; signatures: { white: string; black: string } }
export interface SignedMove { uci: string; signature: string }
/** Only the side giving up can make one of these. */
export interface Concession { side: 'w' | 'b'; how: 'resign' | 'flag'; signature: string }
export interface GameRecord { opening: Opening; moves: SignedMove[]; concession?: Concession }

export interface Verdict {
  id: string
  white: Seat
  black: Seat
  at: number
  plies: number
  /** White's score; undefined when the game was never finished. */
  score?: 0 | 0.5 | 1
}

type Terms = Omit<Opening, 'signatures'>
const terms = (o: Terms) => ['redmate-game', 1, o.white.id, o.white.name ?? '', o.white.number, o.black.id, o.black.name ?? '', o.black.number, o.tc, o.at, o.nonce]
export const gameId = (o: Terms) => digest(terms(o))
export const signOpening = (who: Player, o: Terms) => who.sign(terms(o))

/** What a mover signs: the move and everything that came before it. */
const step = (previous: string, uci: string) => ['move', previous, uci]
export async function signMove(who: Player, game: string, earlier: SignedMove[], uci: string): Promise<SignedMove> {
  let link = game
  for (const m of earlier) link = await digest(step(link, m.uci))
  return { uci, signature: await who.sign(step(link, uci)) }
}
const giveUp = (game: string, how: Concession['how']) => ['concede', game, how]
export const concede = async (who: Player, game: string, side: 'w' | 'b', how: Concession['how']): Promise<Concession> =>
  ({ side, how, signature: await who.sign(giveUp(game, how)) })

/** Throws if anything in the record is forged or impossible. */
export async function verify(record: GameRecord): Promise<Verdict> {
  const { opening, moves, concession } = record
  const { white, black, at, signatures } = opening
  const fail = (why: string): never => { throw new Error(why) }
  if (white.id === black.id) fail('playing oneself')
  if (![white.number, black.number].every((n) => Number.isInteger(n) && n > 0)) fail('bad game number')
  if (!(await signedBy(white.id, terms(opening), signatures.white)) || !(await signedBy(black.id, terms(opening), signatures.black))) fail('opening not signed by both')
  const id = await gameId(opening)
  const board = new Chess()
  let link = id
  for (const m of moves) {
    if (board.isGameOver()) fail('moves after the end')
    const mover = board.turn() === 'w' ? white : black
    if (!(await signedBy(mover.id, step(link, m.uci), m.signature))) fail('move not signed by its mover')
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m.uci)) fail('bad move')
    board.move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] }) // throws if illegal
    link = await digest(step(link, m.uci))
  }
  let score: Verdict['score']
  // The board has the last word: a mate cannot be undone by anything signed afterwards.
  if (board.isCheckmate()) score = board.turn() === 'w' ? 0 : 1
  else if (board.isGameOver()) score = 0.5
  else if (concession) {
    const loser = concession.side === 'w' ? white : black
    if (!(await signedBy(loser.id, giveUp(id, concession.how), concession.signature))) fail('concession not signed by the loser')
    score = concession.side === 'w' ? 0 : 1
  }
  return { id, white, black, at, score, plies: moves.length }
}
