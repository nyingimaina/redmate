// The skills being taught, and how well the player has each. Pure; the day is passed in.
import type { Kind } from '../review/explain'

export type SkillId =
  | 'hanging' | 'safeCapture' | 'defend'
  | 'mate1' | 'escapeCheck' | 'backRank' | 'stalemate'
  | 'fork' | 'pin' | 'skewer' | 'discovered' | 'trapped'

export interface Skill { id: SkillId; stage: 1 | 2 | 3; title: string; why: string; habit: string; question: string }

export const SKILLS: Skill[] = [
  { id: 'hanging', stage: 1, title: 'Take what is free', why: 'An undefended piece is material for nothing.', habit: 'Look at every capture before anything else.', question: 'Which of their pieces has nobody looking after it?' },
  { id: 'safeCapture', stage: 1, title: 'Capture safely', why: 'Taking a defended piece with a bigger one loses material.', habit: 'Before taking, ask what can take back.', question: 'Which capture leaves you ahead once they recapture?' },
  { id: 'defend', stage: 1, title: 'Save your piece', why: 'A piece attacked by a cheaper one is lost unless it moves or the attack is stopped.', habit: 'After their move, ask what it attacks.', question: 'What of yours is under attack, and how do you keep it?' },
  { id: 'mate1', stage: 2, title: 'Mate in one', why: 'Mate ends the game, whatever else is on the board.', habit: 'Try every check you have.', question: 'Which check leaves their king no way out?' },
  { id: 'escapeCheck', stage: 2, title: 'Getting out of check', why: 'Move, block or capture: one is usually much better than the others.', habit: 'List all three ways out before choosing.', question: 'Which way out costs you nothing?' },
  { id: 'backRank', stage: 2, title: 'The back rank', why: 'A king shut in by its own pawns dies to one check along the edge.', habit: 'Give your king a square, and look for theirs that has none.', question: 'Where can their king go if you check along the rank?' },
  { id: 'stalemate', stage: 2, title: 'Mate, not stalemate', why: 'With no legal move and no check the game is drawn, however far ahead you are.', habit: 'Before a quiet move, check they can still reply.', question: 'Which move is check and mate, not just a smothering of moves?' },
  { id: 'fork', stage: 3, title: 'Forks', why: 'One piece attacks two, and only one can get away.', habit: 'Look for squares that touch two targets, above all with a knight.', question: 'Where could one of your pieces hit two things at once?' },
  { id: 'pin', stage: 3, title: 'Pins', why: 'A pinned piece cannot move without exposing something bigger.', habit: 'Look for pieces standing in line with their king or queen.', question: 'Which of their pieces stands in front of something better?' },
  { id: 'skewer', stage: 3, title: 'Skewers', why: 'The big piece must move and leaves what is behind it.', habit: 'Check along lines where their king and queen stand together.', question: 'What stands behind the piece you can attack?' },
  { id: 'discovered', stage: 3, title: 'Discovered attacks', why: 'Moving one piece opens a second attack from behind it.', habit: 'Notice your own pieces that block your rooks, bishops and queen.', question: 'Which of your pieces is standing in the way of another?' },
  { id: 'trapped', stage: 3, title: 'Trapped pieces', why: 'A piece with nowhere to go can be taken at leisure.', habit: 'Count the safe squares of any enemy piece that has strayed.', question: 'Which of their pieces has no safe square?' },
]

export interface Record_ { seen: { ok: boolean; day: number }[]; level: number; solid?: boolean; rusty?: boolean }
export type Records = Partial<Record<SkillId, Record_>>
export type State = 'new' | 'learning' | 'solid' | 'rusty'

const START = 800
export const newRecords = (): Records => ({})
export const levelOf = (r: Records, skill: SkillId) => r[skill]?.level ?? START

export function stateOf(r: Records, skill: SkillId): State {
  const s = r[skill]
  if (!s) return 'new'
  return s.rusty ? 'rusty' : s.solid ? 'solid' : 'learning'
}

/** A first try, right or wrong. */
export function attempt(r: Records, skill: SkillId, ok: boolean, day: number): Records {
  const old = r[skill] ?? { seen: [], level: START }
  const seen = [...old.seen, { ok, day }].slice(-10)
  const proven = ok && seen.filter((s) => s.ok).length >= 8 && new Set(seen.map((s) => s.day)).size >= 2
  const level = Math.max(400, Math.min(1800, old.level + (ok ? 25 : -40)))
  const solid = proven || (ok && !!old.solid)
  const rusty = ok ? !proven && !!old.rusty : !!(old.solid || old.rusty)
  return { ...r, [skill]: { seen, level, solid, rusty } }
}

const BY_MISTAKE: Record<Kind, SkillId> = {
  hanging: 'hanging', exchange: 'safeCapture', missedPiece: 'hanging', mateAllowed: 'escapeCheck', mateMissed: 'mate1', fork: 'fork', stalemate: 'stalemate',
}
export const skillFor = (kind: Kind): SkillId => BY_MISTAKE[kind]

/** Until the first stage is solid, only what can be seen on the board counts. */
export const isBeginner = (r: Records) => SKILLS.some((s) => s.stage === 1 && stateOf(r, s.id) !== 'solid')

/** The weakness that cost most recently, else the first skill not yet solid. */
export function lessonFor(recent: SkillId[], r: Records): Skill {
  const id = recent.find((s) => stateOf(r, s) !== 'solid')
  return SKILLS.find((s) => s.id === id) ?? SKILLS.find((s) => stateOf(r, s.id) !== 'solid') ?? SKILLS[0]!
}
