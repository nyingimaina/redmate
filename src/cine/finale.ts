// Glue between the game and the 3D stage: builds shot specs from game facts. Kept apart from
// stage.ts so main.ts can lazy-load the whole 3D chunk through this one module.
import { describeFinisher, pickFinisher } from '../core/finishers'
import { pickMoments, type Moment } from '../core/reel'
import type { Color, GameEvent, GameOverEvent, PieceType, PlyEvent, Roster } from '../core/types'
import { appearanceOf } from '../rig/appearance'
import type { CineSpec } from './stage'

export { playCinematic } from './stage'

const FIREARMS = /musket|gun/ // roster weapon ids that fire a shot rather than loose a missile

type Opts = Pick<CineSpec, 'gore' | 'volume'> & { pack: Parameters<typeof describeFinisher>[0]['pack']; replay?: boolean }

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')
const kingOf = (roster: Roster, c: Color) => roster.characters[c === 'w' ? 'w-e1' : 'b-e8']

export function specForMate(ev: PlyEvent, roster: Roster, o: Opts): CineSpec {
  const mate = ev.mate!
  const attacker = ev.attackerId ? roster.characters[ev.attackerId] : undefined
  const victim = mate.victimId ? roster.characters[mate.victimId] : undefined
  const type = ev.promotion ?? ev.piece.type
  const d = describeFinisher({ id: mate.finisherId, attackerType: type, victimType: 'k', attacker, victim, pack: o.pack })
  return {
    attacker: appearanceOf(attacker, type, ev.mover),
    victim: appearanceOf(victim, 'k', other(ev.mover)),
    attackId: d.attackId, deathId: d.deathId, weapon: attacker?.weapon.class ?? 'blade',
    title: d.title, line: d.line, gore: o.gore, volume: o.volume,
    firearm: FIREARMS.test(attacker?.weapon.id ?? ''),
  }
}

/** One replay shot: a capture, a check, a promotion or a march, as it was played. */
function specForMoment({ kind, ev }: Moment, roster: Roster, o: Opts, angle: number): CineSpec {
  const attacker = ev.attackerId ? roster.characters[ev.attackerId] : undefined
  const type: PieceType = ev.promotion ?? ev.piece.type
  const enemy = other(ev.mover)
  const victim = ev.captured ? (ev.captured.victimId ? roster.characters[ev.captured.victimId] : undefined) : kingOf(roster, enemy)
  const victimType: PieceType = ev.captured?.piece.type ?? 'k'
  const cls = attacker?.weapon.class ?? 'unarmed'
  const d = describeFinisher({ id: ev.captured?.finisherId ?? pickFinisher(0, ev.ply, cls, victimType), attackerType: type, victimType, attacker, victim, pack: o.pack })
  const who = attacker?.name ?? (ev.mover === 'w' ? 'White' : 'Black')
  const caption = kind === 'strike' ? `${who} takes ${victim?.name ?? 'a piece'}`
    : kind === 'check' ? `${who} gives check`
    : kind === 'promote' ? `${who} is promoted`
    : `${who} advances`
  return {
    shot: kind, angle, caption: `${caption} · ${ev.san}`,
    attacker: appearanceOf(attacker, type, ev.mover),
    victim: appearanceOf(victim, victimType, enemy),
    attackId: d.attackId, deathId: d.deathId, weapon: cls,
    title: '', line: '', gore: o.gore, volume: o.volume,
    firearm: FIREARMS.test(attacker?.weapon.id ?? ''),
  }
}

/** Resignation: the loser's king kneels. Draw: the two kings face each other and hold. */
function specForEnding(end: GameOverEvent, roster: Roster, o: Opts): CineSpec {
  const winner: Color = end.result === 'b' ? 'b' : 'w'
  const a = kingOf(roster, winner), v = kingOf(roster, other(winner))
  const draw = end.result === 'draw'
  return {
    shot: draw ? 'standoff' : 'yield',
    attacker: appearanceOf(a, 'k', winner),
    victim: appearanceOf(v, 'k', other(winner)),
    attackId: '', deathId: '', weapon: a?.weapon.class ?? 'blade',
    title: draw ? (end.reason === 'stalemate' ? 'Stalemate' : 'Draw') : `${v?.name ?? 'The king'} yields`,
    line: draw ? (end.reason === 'stalemate' ? 'Neither side can move' : end.reason) : `${winner === 'w' ? 'White' : 'Black'} wins`,
    gore: o.gore, volume: o.volume,
  }
}

/** The whole end-of-game scene: up to five recent moments, then the finale (six shots in all). */
export function specsForGame(log: readonly GameEvent[], roster: Roster, o: Opts): CineSpec[] {
  const end = log[log.length - 1]
  if (end?.kind !== 'gameover') return []
  const plies = log.filter((e): e is PlyEvent => e.kind === 'ply')
  const mate = plies[plies.length - 1]?.mate ? plies.pop() : undefined
  const moments = o.replay === false ? [] : pickMoments(plies, 5)
  return [
    ...moments.map((m, i) => specForMoment(m, roster, o, i)),
    mate ? specForMate(mate, roster, o) : specForEnding(end, roster, o),
  ]
}

/** For trying the look without finishing a game: the moves so far, then a random attacker against the enemy king. */
export function specsForPreview(log: readonly GameEvent[], roster: Roster, o: Opts): CineSpec[] {
  const plies = log.filter((e): e is PlyEvent => e.kind === 'ply')
  const moments = o.replay === false ? [] : pickMoments(plies, 5)
  const all = Object.values(roster.characters)
  const side: Color = Math.random() < 0.5 ? 'w' : 'b'
  const mine = all.filter((c) => c.id.startsWith(side + '-'))
  // Gunners are rare in the roster; show one now and then so the preview can.
  const gunners = mine.filter((c) => FIREARMS.test(c.weapon.id))
  const pool = gunners.length && Math.random() < 0.3 ? gunners : mine
  const attacker = pool[Math.floor(Math.random() * pool.length)]!
  const king = kingOf(roster, other(side))!
  const type = attacker.baseType
  const id = pickFinisher((Math.random() * 2 ** 32) >>> 0, 1, attacker.weapon.class, 'k')
  const d = describeFinisher({ id, attackerType: type, victimType: 'k', attacker, victim: king, pack: o.pack })
  return [
    ...moments.map((m, i) => specForMoment(m, roster, o, i)),
    {
      attacker: appearanceOf(attacker, type, side), victim: appearanceOf(king, 'k', other(side)),
      attackId: d.attackId, deathId: d.deathId, weapon: attacker.weapon.class,
      title: d.title, line: d.line, gore: o.gore, volume: o.volume,
      firearm: FIREARMS.test(attacker.weapon.id),
    },
  ]
}
