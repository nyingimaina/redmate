import { newKeys, player, type Player } from './keys'
import { concede, gameId, signMove, signOpening, verify, type GameRecord, type SignedMove } from './record'
import { PAIR_PER_DAY, table } from './table'

let failed = 0
const check = (name: string, ok: boolean) => { console.log(ok ? 'ok  -' : 'FAIL -', name); if (!ok) failed++ }
const rejects = (r: GameRecord) => verify(r).then(() => false, () => true)

const ann = await player(await newKeys()), ben = await player(await newKeys()), eve = await player(await newKeys())
let n = 0
async function play(white: Player, black: Player, line: string, numbers = [1, 1], at = 1000 + n): Promise<GameRecord> {
  const terms = { white: { id: white.id, number: numbers[0]! }, black: { id: black.id, number: numbers[1]! }, tc: '', at, nonce: `n${n++}` }
  const opening = { ...terms, signatures: { white: await signOpening(white, terms), black: await signOpening(black, terms) } }
  const game = await gameId(terms)
  const moves: SignedMove[] = []
  for (const uci of line.split(' ').filter(Boolean)) moves.push(await signMove(moves.length % 2 ? black : white, game, moves, uci))
  return { opening, moves }
}

const MATE = 'f2f3 e7e5 g2g4 d8h4' // black mates
const mate = await play(ann, ben, MATE)
check('a mate proves itself', (await verify(mate)).score === 0)
check('an open game scores nothing', (await verify(await play(ann, ben, 'e2e4'))).score === undefined)
const open = await play(ann, ben, 'e2e4 e7e5')
const game = await gameId(open.opening)
check('a resignation signed by the loser counts', (await verify({ ...open, concession: await concede(ben, game, 'b', 'resign') })).score === 1)
check('nobody can resign for someone else', await rejects({ ...open, concession: await concede(ann, game, 'b', 'resign') }))
check('a mate cannot be taken back', (await verify({ ...mate, concession: await concede(ben, await gameId(mate.opening), 'b', 'resign') })).score === 0)
check('a changed move is caught', await rejects({ ...mate, moves: mate.moves.map((m, i) => (i === 1 ? { ...m, uci: 'e7e6' } : m)) }))
check('a dropped move is caught', await rejects({ ...mate, moves: mate.moves.slice(1) }))
check('a move from another game is caught', await rejects({ ...open, moves: mate.moves }))
check('the opening cannot be rewritten', await rejects({ ...mate, opening: { ...mate.opening, at: 5 } }))
check('an outsider cannot take a seat', await rejects({ ...mate, opening: { ...mate.opening, white: { id: eve.id, number: 1 } } }))

const farm: GameRecord[] = []
for (let i = 1; i <= 8; i++) farm.push(await play(ann, ben, MATE, [i, i]))
const farmed = await table(farm)
check('beating a friend all day stops paying', farmed.find((s) => s.id === ben.id)!.rating.wins === PAIR_PER_DAY)
check('a short list of opponents stays provisional', farmed.every((s) => s.provisional))
check('order of arrival does not matter', JSON.stringify(await table([...farm].reverse())) === JSON.stringify(farmed))
check('a copy counts once', (await table([mate, mate])).find((s) => s.id === ben.id)!.rating.wins === 1)
check('a skipped number shows as missing', (await table([farm[0]!, farm[2]!])).find((s) => s.id === ann.id)!.missing === 1)
const twice = await table([mate, await play(ann, eve, MATE, [1, 1])])
check('reusing a number is exposed', twice.find((s) => s.id === ann.id)!.doubled)

if (failed) process.exit(1)
console.log('RANK TESTS PASSED')
