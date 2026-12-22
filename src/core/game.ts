import { Chess } from 'chess.js'
import type { Move } from 'chess.js'
import type { ChessClock } from './clock'
import { isValidFinisher, pickFinisher } from './finishers'
import { generateRoster } from './roster'
import type {
  BoardState, Color, GameEvent, LegalMove, MoveMsg, PieceType, PlyEvent, Presenter, Roster, Square, Transport, WeaponClass,
} from './types'

export type Seat = 'local' | 'remote'

export interface GameOptions {
  seats: Record<Color, Seat>
  presenter: Presenter
  /** Required if any seat is remote. */
  transport?: Transport
  /** Shared by both clients so finisher picks agree. */
  seed?: number
  startFen?: string
  /** Stop after this many plies (used by tests). */
  maxPlies?: number
  /** Moves already played (rejoining an online room). Replayed silently, no animations. */
  history?: MoveMsg[]
  /** Timed game. Runs only while a move is awaited (never during animations), from Black's first turn on. */
  clock?: ChessClock
  /** The remote seat is another device: it keeps its own clock and calls its own flag. */
  peer?: boolean
  /** Defaults to generateRoster(seed): every client derives the same characters from the seed. */
  roster?: Roster
}

export function boardOf(chess: Chess, ids?: Map<Square, string>): BoardState {
  const out: BoardState = {}
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell) continue
      const id = ids?.get(cell.square)
      out[cell.square] = { type: cell.type as PieceType, color: cell.color, ...(id ? { id } : {}) }
    }
  }
  return out
}

/**
 * The rules authority. It owns the position, asks the presenter for local moves,
 * asks the transport for remote moves, and emits events. It never reads a clock
 * and never knows what an animation looks like.
 */
export class Game {
  readonly chess: Chess
  readonly seed: number
  readonly roster: Roster
  readonly log: GameEvent[] = []
  private stopped = false
  /** The side that gave up, and the hook that wakes the game loop when it happens. */
  private gaveUp?: Color
  private wake!: () => void
  private flagged?: Color
  private flagTimer?: ReturnType<typeof setTimeout>
  private readonly resignation = new Promise<void>((r) => { this.wake = r })
  /** Which character stands on which square; follows pieces through moves, captures, castling. */
  private ids = new Map<Square, string>()

  constructor(private opts: GameOptions) {
    this.chess = new Chess(opts.startFen)
    this.seed = opts.seed ?? 1
    this.roster = opts.roster ?? generateRoster(this.seed)
    if (!opts.startFen) for (const [sq, id] of Object.entries(this.roster.bySquare)) this.ids.set(sq, id)
    for (const m of opts.history ?? []) {
      const ev = this.apply(m)
      if (!ev) throw new Error('invalid move in history')
      this.log.push(ev)
    }
    const remote = (['w', 'b'] as Color[]).filter((c) => opts.seats[c] === 'remote')
    if (remote.length && !opts.transport) throw new Error('remote seat needs a transport')
    if (opts.transport) {
      opts.transport.onResign = (side) => this.concede(side)
      opts.transport.onFlag = (side) => this.flag(side)
    }
    opts.transport?.start(this.chess.fen(), remote)
  }

  /** A local player gives up `side`. Ignored once the game is decided. */
  resign(side: Color) {
    if (this.gaveUp || this.stopped || this.chess.isGameOver()) return
    this.opts.transport?.resign?.()
    this.concede(side)
  }

  private concede(side: Color) {
    if (this.gaveUp || this.flagged || this.chess.isGameOver()) return
    this.gaveUp = side
    this.wake()
  }

  get clock() { return this.opts.clock }

  private flag(side: Color) {
    if (this.gaveUp || this.flagged || this.chess.isGameOver()) return
    this.flagged = side
    this.wake()
  }

  private startClock(turn: Color) {
    const { clock, peer, seats, transport } = this.opts
    if (!clock || this.chess.history().length === 0) return // White's first move is free
    clock.start(turn)
    if (peer && seats[turn] === 'remote') return // theirs to call
    this.flagTimer = setTimeout(() => { if (peer) transport?.flag?.(); this.flag(turn) }, clock.remaining(turn))
  }

  private stopClock(turn: Color, moved: boolean) {
    const { clock } = this.opts
    clearTimeout(this.flagTimer)
    if (!clock) return
    if (moved && this.chess.history().length > 0) clock.moved(turn)
    else clock.stop()
  }

  stop() {
    this.stopped = true
    clearTimeout(this.flagTimer)
    this.opts.clock?.stop()
    this.opts.transport?.close()
  }

  async run(): Promise<GameEvent | undefined> {
    const { presenter, transport, seats } = this.opts
    presenter.setRoster?.(this.roster)
    presenter.setPosition(boardOf(this.chess, this.ids))
    let last: GameEvent | undefined

    while (!this.stopped) {
      if (this.opts.maxPlies && this.chess.history().length >= this.opts.maxPlies) break
      const over = this.gameOver()
      if (over) {
        await this.emit(over)
        return over
      }

      const turn = this.chess.turn() as Color
      presenter.setStatus(`${turn === 'w' ? 'White' : 'Black'} to move${this.chess.inCheck() ? ' - CHECK' : ''}`)
      let msg: MoveMsg
      let local = seats[turn] === 'local'
      this.startClock(turn)

      if (local) {
        const legal = this.legalMoves()
        const pick = await Promise.race([presenter.pickMove(legal, turn, this.chess.fen()), this.resignation])
        if (this.stopped) return last
        if (!pick) { this.stopClock(turn, false); continue } // resigned or out of time while choosing
        this.stopClock(turn, true)
        const m = this.findMove(pick)
        if (!m) throw new Error('presenter returned an illegal move')
        msg = { from: pick.from, to: pick.to, promotion: pick.promotion }
        if (m.captured) {
          msg.finisherId = pickFinisher(this.seed, this.chess.history().length + 1, this.weaponClassAt(m.from), m.captured as PieceType)
        }
      } else {
        const theirs = await Promise.race([transport!.nextMove(), this.resignation])
        if (this.stopped) return last
        if (!theirs) { this.stopClock(turn, false); continue }
        this.stopClock(turn, true)
        msg = theirs
        if (this.opts.peer && msg.left !== undefined) this.opts.clock?.set(turn, msg.left)
      }

      const ev = this.apply(msg)
      if (!ev) {
        if (local) throw new Error('illegal local move')
        console.warn('rejected illegal remote move', msg)
        continue // ignore it and wait for a legal one
      }
      // Send BEFORE awaiting the animation so the opponent/engine can think meanwhile.
      if (local) transport?.send(this.opts.clock ? { ...msg, left: this.opts.clock.remaining(turn) } : msg, this.chess.fen())
      last = ev
      await this.emit(ev)
    }
    return last
  }

  private async emit(ev: GameEvent) {
    this.log.push(ev)
    await this.opts.presenter.play(ev)
  }

  private weaponClassAt(sq: Square): WeaponClass {
    const id = this.ids.get(sq)
    return (id && this.roster.characters[id]?.weapon.class) || 'unarmed'
  }

  private legalMoves(): LegalMove[] {
    return this.chess.moves({ verbose: true }).map((m) => ({
      from: m.from, to: m.to, promotion: m.promotion as PieceType | undefined,
    }))
  }

  private findMove(p: LegalMove): Move | undefined {
    return this.chess
      .moves({ verbose: true })
      .find((m) => m.from === p.from && m.to === p.to && (m.promotion ?? undefined) === (p.promotion ?? undefined))
  }

  /** Validates and applies a move; returns null if illegal. */
  private apply(msg: MoveMsg): PlyEvent | null {
    const legal = this.findMove(msg)
    if (!legal) return null
    const ply = this.chess.history().length + 1
    const mover = this.chess.turn() as Color
    const cls = this.weaponClassAt(msg.from)
    const m = this.chess.move({ from: msg.from, to: msg.to, promotion: msg.promotion })

    const ev: PlyEvent = {
      kind: 'ply', ply, san: m.san, mover, from: m.from, to: m.to,
      piece: { type: m.piece as PieceType, color: mover },
      promotion: m.promotion as PieceType | undefined,
      check: this.chess.inCheck(),
      replies: this.chess.moves().length,
      mateThreat: this.threatensMate(mover),
      boardAfter: {},
    }
    const attackerId = this.ids.get(m.from)
    if (attackerId) ev.attackerId = attackerId
    if (m.captured) {
      const ep = m.flags.includes('e')
      const square = ep ? m.to[0]! + m.from[1]! : m.to
      const attacker = m.piece as PieceType
      const victim = m.captured as PieceType
      // Never trust a remote finisherId blindly: fall back to the shared deterministic pick.
      const finisherId = isValidFinisher(msg.finisherId, cls, victim)
        ? msg.finisherId
        : pickFinisher(this.seed, ply, cls, victim)
      const victimId = this.ids.get(square)
      ev.captured = { piece: { type: victim, color: mover === 'w' ? 'b' : 'w' }, square, finisherId, ...(victimId ? { victimId } : {}) }
      this.ids.delete(square)
      void attacker
    }
    if (m.flags.includes('k') || m.flags.includes('q')) {
      const rank = m.from[1]!
      ev.castle = m.flags.includes('k')
        ? { rookFrom: 'h' + rank, rookTo: 'f' + rank }
        : { rookFrom: 'a' + rank, rookTo: 'd' + rank }
      const rookId = this.ids.get(ev.castle.rookFrom)
      this.ids.delete(ev.castle.rookFrom)
      if (rookId) this.ids.set(ev.castle.rookTo, rookId)
    }
    this.ids.delete(m.from)
    if (attackerId) this.ids.set(m.to, attackerId)
    ev.boardAfter = boardOf(this.chess, this.ids)
    if (this.chess.isCheckmate()) {
      const square = this.kingSquare(this.chess.turn() as Color)
      if (square) {
        const victimId = this.ids.get(square)
        ev.mate = { square, finisherId: pickFinisher(this.seed, ply, cls, 'k'), ...(victimId ? { victimId } : {}) }
      }
    }
    return ev
  }

  private kingSquare(side: Color): Square | undefined {
    for (const row of this.chess.board()) for (const p of row) if (p && p.type === 'k' && p.color === side) return p.square
    return undefined
  }

  /** Is checkmate one move away for either side? (The mover threatening it, or the side to move having it right now.) */
  private threatensMate(mover: Color): boolean {
    if (this.chess.isGameOver()) return false
    const mateIn1 = (c: Chess) => {
      for (const mv of c.moves()) {
        c.move(mv)
        const mate = c.isCheckmate()
        c.undo()
        if (mate) return true
      }
      return false
    }
    try {
      if (mateIn1(this.chess)) return true // the side to move can mate right now
      if (this.chess.inCheck()) return false // cannot hand the move back while the opponent is in check
      const parts = this.chess.fen().split(' ')
      parts[1] = mover
      parts[3] = '-'
      return mateIn1(new Chess(parts.join(' '))) // the mover would mate if allowed another move
    } catch {
      return false // a position chess.js will not load: report no threat
    }
  }

  private gameOver(): GameEvent | null {
    const c = this.chess
    if (this.flagged) {
      const winner: Color = this.flagged === 'w' ? 'b' : 'w'
      // Out of time against a bare king is a draw: there is nothing left to mate with.
      const bare = c.board().flat().filter((p) => p?.color === winner).length === 1
      const loserKing = bare ? undefined : this.kingSquare(this.flagged)
      return { kind: 'gameover', result: bare ? 'draw' : winner, reason: 'time', ...(loserKing ? { loserKing } : {}), boardAfter: boardOf(c, this.ids) }
    }
    if (this.gaveUp) {
      const loserKing = this.kingSquare(this.gaveUp)
      return { kind: 'gameover', result: this.gaveUp === 'w' ? 'b' : 'w', reason: 'resignation', ...(loserKing ? { loserKing } : {}), boardAfter: boardOf(c, this.ids) }
    }
    if (!c.isGameOver()) return null
    const boardAfter = boardOf(c, this.ids)
    if (c.isCheckmate()) {
      const loserKing = this.kingSquare(c.turn() as Color)
      return { kind: 'gameover', result: c.turn() === 'w' ? 'b' : 'w', reason: 'checkmate', ...(loserKing ? { loserKing } : {}), boardAfter }
    }
    const reason = c.isStalemate() ? 'stalemate'
      : c.isInsufficientMaterial() ? 'insufficient material'
      : c.isThreefoldRepetition() ? 'threefold repetition' : 'draw'
    return { kind: 'gameover', result: 'draw', reason, boardAfter }
  }
}
