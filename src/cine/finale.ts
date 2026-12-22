// Glue between the game and the 3D stage: builds a scene spec from game facts. Kept apart from
// stage.ts so main.ts can lazy-load the whole 3D chunk through this one module.
import { describeFinisher, pickFinisher } from '../core/finishers'
import type { PlyEvent, Roster } from '../core/types'
import { appearanceOf } from '../rig/appearance'
import type { CineSpec } from './stage'

export { playCinematic } from './stage'

const FIREARMS = /musket|gun/ // roster weapon ids that fire a shot rather than loose a missile

type Opts = Pick<CineSpec, 'gore' | 'volume'> & { pack: Parameters<typeof describeFinisher>[0]['pack'] }

export function specForMate(ev: PlyEvent, roster: Roster, o: Opts): CineSpec {
  const mate = ev.mate!
  const attacker = ev.attackerId ? roster.characters[ev.attackerId] : undefined
  const victim = mate.victimId ? roster.characters[mate.victimId] : undefined
  const type = ev.promotion ?? ev.piece.type
  const d = describeFinisher({ id: mate.finisherId, attackerType: type, victimType: 'k', attacker, victim, pack: o.pack })
  return {
    attacker: appearanceOf(attacker, type, ev.mover),
    victim: appearanceOf(victim, 'k', ev.mover === 'w' ? 'b' : 'w'),
    attackId: d.attackId, deathId: d.deathId, weapon: attacker?.weapon.class ?? 'blade',
    title: d.title, line: d.line, gore: o.gore, volume: o.volume,
    firearm: FIREARMS.test(attacker?.weapon.id ?? ''),
  }
}

/** A sample scene (random attacker against the enemy king) for trying the look without playing to mate. */
export function specForPreview(roster: Roster, o: Opts): CineSpec {
  const all = Object.values(roster.characters)
  const side = Math.random() < 0.5 ? 'w' : 'b'
  const mine = all.filter((c) => c.id.startsWith(side + '-'))
  // Gunners are rare in the roster; show one now and then so the preview can.
  const gunners = mine.filter((c) => FIREARMS.test(c.weapon.id))
  const pool = gunners.length && Math.random() < 0.3 ? gunners : mine
  const attacker = pool[Math.floor(Math.random() * pool.length)]!
  const king = all.find((c) => c.id === (side === 'w' ? 'b-e8' : 'w-e1'))!
  const type = attacker.id.endsWith('1') || attacker.id.endsWith('8') ? ({ a: 'r', b: 'n', c: 'b', d: 'q', e: 'k', f: 'b', g: 'n', h: 'r' } as const)[attacker.id[2] as 'a'] : 'p'
  const id = pickFinisher((Math.random() * 2 ** 32) >>> 0, 1, attacker.weapon.class, 'k')
  const d = describeFinisher({ id, attackerType: type, victimType: 'k', attacker, victim: king, pack: o.pack })
  return {
    attacker: appearanceOf(attacker, type, side), victim: appearanceOf(king, 'k', side === 'w' ? 'b' : 'w'),
    attackId: d.attackId, deathId: d.deathId, weapon: attacker.weapon.class,
    title: d.title, line: d.line, gore: o.gore, volume: o.volume,
    firearm: FIREARMS.test(attacker.weapon.id),
  }
}
