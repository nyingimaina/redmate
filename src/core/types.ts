// Pure types shared by the core, transports and presenters. No DOM here.
export type Color = 'w' | 'b'
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k'
export type Square = string // 'e4'

export interface PieceRef {
  type: PieceType
  color: Color
  /** Character identity (see Roster). Follows the piece as it moves; absent for custom start FENs. */
  id?: string
}

// ---- Roster: who each piece IS. Pure data, derived from the game seed on every client. ----
export type WeaponClass = 'blade' | 'blunt' | 'polearm' | 'ranged' | 'unarmed'
export type Gender = 'f' | 'm'

export interface Weapon {
  id: string
  class: WeaponClass
  /** Historical name and its sci-fi re-skin. Same animation family; presenters pick by style pack. */
  real: string
  scifi: string
}

export interface Character {
  id: string // "w-e2": colour + starting square, stable for the whole game
  color: Color
  baseType: PieceType // the piece it started as (a promoted pawn keeps its character)
  name: string
  gender: Gender
  culture: string // culture id
  cultureName: string
  region: 'africa' | 'other'
  weapon: Weapon
}

export interface Roster {
  characters: Record<string, Character>
  /** Starting square -> character id (standard start position). */
  bySquare: Record<Square, string>
  /** Which gender each side's pawns are (opposite by design; seed decides who is who). */
  pawnGender: Record<Color, Gender>
}

export type BoardState = Record<Square, PieceRef>

export interface LegalMove {
  from: Square
  to: Square
  promotion?: PieceType
}

/** Wire format: the only thing that crosses a Transport. Tiny and animation-free. */
export interface MoveMsg extends LegalMove {
  /** Chosen by the mover so both clients show the same kill. */
  finisherId?: string
}

/** One event per ply. Presenters turn this into visuals; the core never waits on timers. */
export interface PlyEvent {
  kind: 'ply'
  ply: number // 1-based
  san: string
  mover: Color
  from: Square
  to: Square
  piece: PieceRef
  attackerId?: string
  captured?: { piece: PieceRef; square: Square; finisherId: string; victimId?: string }
  castle?: { rookFrom: Square; rookTo: Square }
  promotion?: PieceType
  check: boolean
  /** Legal replies the side to move has after this ply (0 = mate or stalemate). Drives dramatic tension (music). */
  replies: number
  /** True when the side that just moved threatens checkmate on its next move (the position is one tempo from mate). */
  mateThreat: boolean
  /** Set on the mating move: the climactic finisher played ON the king. Derived deterministically (seed + ply + attacker class), so it is never sent over the wire. */
  mate?: { square: Square; finisherId: string; victimId?: string }
  boardAfter: BoardState
}

export interface GameOverEvent {
  kind: 'gameover'
  result: 'w' | 'b' | 'draw'
  reason: string
  /** Square of the checkmated king (only for checkmate), so presenters can leave it fallen. */
  loserKing?: Square
  boardAfter: BoardState
}

export type GameEvent = PlyEvent | GameOverEvent

/**
 * Channel to the "other side" of the game. Hot-seat uses none; AI and online play
 * implement this. Sending never blocks on the reply, so an engine (or a remote
 * player) can think while our animation is still playing.
 */
export interface Transport {
  /** Called once with the starting FEN and which colors the REMOTE side plays. */
  start(fen: string, remoteColors: Color[]): void
  /** Our local player moved; `fen` is the position after the move. */
  send(move: MoveMsg, fen: string): void
  /** Resolves with the next move from the remote side (queued if it arrived early). */
  nextMove(): Promise<MoveMsg>
  close(): void
  /** Optional (online): tell the other side we give up, and hear when a side does. */
  resign?(): void
  onResign?: (side: Color) => void
  /** Online timed games: the relay keeps the official time and calls the flag. */
  onClock?: (state: { w: number; b: number; running: Color | null }) => void
  onFlag?: (side: Color) => void
}

/** Everything visual. Swap implementations (DOM, Pixi, Three...) without touching the core. */
export interface Presenter {
  init(container: HTMLElement): Promise<void> | void
  setPosition(board: BoardState): void
  /** Resolves when the animation finishes OR was skipped. */
  play(event: GameEvent): Promise<void>
  /** Snap any running animation to its end state. */
  skip(): void
  /** Hit-testing and input are the presenter's job; it hands back a legal move. */
  pickMove(legal: LegalMove[], turn: Color, fen: string): Promise<LegalMove>
  setStatus(text: string): void
  /** Optional: receives the roster once at game start (names, weapons, cultures). */
  setRoster?(roster: Roster): void
}
