// Every way the duel can end. Pure data: what is held, how it is delivered, what it does.

export type WeaponId =
  | 'chainsaw' | 'shotgun' | 'revolver' | 'crossbow' | 'longbow' | 'throwaxe' | 'sawdisc' | 'launcher' | 'flamer' | 'plasma'
  | 'raygun' | 'cryo' | 'coil' | 'gravity' | 'voidorb' | 'scythe' | 'hook' | 'cleaver' | 'skullstaff' | 'pitchfork'

/** sweep / overhead / thrust close in; shoot, throw and cast stay back. The last three are choreographed by hand. */
export type Move = 'sweep' | 'overhead' | 'thrust' | 'shoot' | 'throw' | 'cast' | 'execute' | 'disarm' | 'impale'
export type Effect =
  | 'wound' | 'head' | 'skull' | 'arm' | 'armhead' | 'halve' | 'burst'
  | 'launch' | 'ash' | 'shatter' | 'shock' | 'slam' | 'void' | 'sink'
export type Shot = 'pellets' | 'bullet' | 'bolt' | 'arrows' | 'weapon' | 'rocket' | 'flame' | 'ray' | 'frost' | 'lightning' | 'chain'
/** The noise the weapon makes as it is used. */
export type Voice = 'swing' | 'saw' | 'gun' | 'bow' | 'blast' | 'fire' | 'beam' | 'ice' | 'zap' | 'void' | 'chain' | 'hum'
/** The noise of what it does to the loser. */
export type Blow = 'sever' | 'crush' | 'stab' | 'blast' | 'fire' | 'ice' | 'zap' | 'void'

export interface FinisherDef {
  id: string
  title: string
  weapon?: WeaponId // otherwise the king's own
  move: Move
  at: 'head' | 'neck' | 'chest' | 'waist'
  effect: Effect
  shot?: Shot
  voice: Voice
  blow: Blow
  /** The loser is on their knees for it. */
  kneel?: boolean
  /** A point goes in and stays: the loser hangs on it. */
  skewer?: boolean
}

const f = (id: string, title: string, weapon: WeaponId | undefined, move: Move, at: FinisherDef['at'], effect: Effect, voice: Voice, blow: Blow, extra: Partial<FinisherDef> = {}): FinisherDef =>
  ({ id, title, weapon, move, at, effect, voice, blow, ...extra })

export const FINISHERS: FinisherDef[] = [
  f('behead', 'Beheaded', undefined, 'sweep', 'neck', 'head', 'swing', 'sever', { kneel: true }),
  f('disarm', 'Disarmed and run through', undefined, 'disarm', 'chest', 'arm', 'swing', 'stab', { skewer: true }),
  f('impale', 'Impaled', undefined, 'impale', 'chest', 'wound', 'swing', 'stab', { skewer: true }),
  f('crush', 'Skull crushed', undefined, 'overhead', 'head', 'skull', 'swing', 'crush', { kneel: true }),
  f('execute', 'Executed', undefined, 'execute', 'neck', 'wound', 'swing', 'stab', { kneel: true }),
  // horror
  f('chainsaw', 'Sawn in half', 'chainsaw', 'sweep', 'waist', 'halve', 'saw', 'sever'),
  f('reaped', 'Reaped', 'scythe', 'sweep', 'neck', 'head', 'swing', 'sever'),
  f('butcher', 'Butchered', 'cleaver', 'overhead', 'neck', 'armhead', 'swing', 'sever', { kneel: true }),
  f('hook', 'Hooked and torn', 'hook', 'throw', 'chest', 'arm', 'chain', 'sever', { shot: 'chain' }),
  f('dragged', 'Dragged under', 'skullstaff', 'cast', 'chest', 'sink', 'hum', 'void'),
  f('pitchfork', 'Pitchforked', 'pitchfork', 'impale', 'chest', 'wound', 'swing', 'stab', { skewer: true }),
  // firearms and missiles
  f('buckshot', 'Both barrels', 'shotgun', 'shoot', 'head', 'skull', 'gun', 'crush', { shot: 'pellets' }),
  f('highnoon', 'High noon', 'revolver', 'shoot', 'chest', 'launch', 'gun', 'stab', { shot: 'bullet' }),
  f('crossbow', 'Bolted', 'crossbow', 'shoot', 'head', 'wound', 'bow', 'stab', { shot: 'bolt' }),
  f('arrows', 'Feathered', 'longbow', 'shoot', 'chest', 'wound', 'bow', 'stab', { shot: 'arrows' }),
  f('throwaxe', 'Axe to the face', 'throwaxe', 'throw', 'head', 'wound', 'swing', 'crush', { shot: 'weapon' }),
  f('sawdisc', 'Disc cut', 'sawdisc', 'throw', 'neck', 'head', 'saw', 'sever', { shot: 'weapon' }),
  f('rocket', 'Blown to pieces', 'launcher', 'shoot', 'chest', 'burst', 'fire', 'blast', { shot: 'rocket' }),
  f('flame', 'Burnt to ash', 'flamer', 'shoot', 'chest', 'ash', 'fire', 'fire', { shot: 'flame' }),
  // science fiction
  f('plasma', 'Plasma cleaved', 'plasma', 'sweep', 'waist', 'halve', 'beam', 'sever'),
  f('disintegrate', 'Disintegrated', 'raygun', 'shoot', 'chest', 'ash', 'beam', 'zap', { shot: 'ray' }),
  f('frozen', 'Frozen and shattered', 'cryo', 'shoot', 'chest', 'shatter', 'ice', 'ice', { shot: 'frost' }),
  f('shock', 'Electrocuted', 'coil', 'shoot', 'chest', 'shock', 'zap', 'zap', { shot: 'lightning' }),
  f('gravity', 'Lifted and slammed', 'gravity', 'cast', 'chest', 'slam', 'hum', 'crush'),
  f('singularity', 'Swallowed by the void', 'voidorb', 'cast', 'chest', 'void', 'void', 'void'),
]

export type FinisherId = string
export const finisher = (id: FinisherId) => FINISHERS.find((x) => x.id === id) ?? FINISHERS[0]!

/** A random ending that has not been seen for a long while. `recent` is newest last. */
export function pickFinisher(recent: readonly string[], rnd: () => number = Math.random): FinisherId {
  const fresh = FINISHERS.filter((x) => !recent.includes(x.id))
  const pool = fresh.length ? fresh : FINISHERS.filter((x) => x.id !== recent[recent.length - 1])
  return pool[Math.floor(rnd() * pool.length)]!.id
}
/** How many endings must pass before one can come round again. */
export const MEMORY = 18
