import './style.css'
import { advantage } from './core/advantage'
import { applyTheme, BOARDS, STYLES, type Board, type Mode, type StyleId } from './ui/theme'
import { dress, sheet, stacked } from './ui/sheet'
import { createReviewController } from './review/controller'
import { createLozza } from './review/lozza'
import { createBackgroundReview } from './review/background'
import { openMovesFromStatus } from './ui/movesfromstatus'
import { createStore, deviceBackend } from './review/store'
import { fensOf } from './review/position'
import { createDeck, deviceCards, withDeck } from './learn/deck'
import { coachPresenter } from './learn/coach'
import { blundersPerGame, createProgress, trackedDeck } from './learn/progress'
import { parsePool, type Puzzle } from './learn/puzzles'
import { openSession } from './learn/session'
import { attachPractice } from './learn/attach'
import { attachHintLadder } from './learn/ladder'
import { AI_RATINGS, games, LEVEL_RUNG, NEW_RATING, provisional, rate, type Rating } from './core/rating'
import { mountShell } from './ui/shell'
import { Strips } from './ui/strips'
import { GAME_NAME } from './config'
import { wordmark } from './ui/wordmark'
import { Chess } from 'chess.js'
import { boardOf, Game } from './core/game'
import type { Seat } from './core/game'
import type { Color, MoveMsg, PlyEvent, Transport } from './core/types'
import { AITransport } from './transport/ai'
import { humanPace } from './transport/pace'
import { createWorkerEngine } from './transport/workerEngine'
import { PeerSession, type Deal, type Speakers } from './transport/peer'
import { wordsFrom } from './net/words'
import { offerUpdate } from './ui/update'
import { closeLobby, openLobby } from './ui/lobby'
import { catchUp, ranked, rankedNote } from './ui/ranked'
import { Sfx } from './audio/engine'
import { moodOf } from './audio/mood'
import { Music } from './audio/music'
import { RECIPES } from './audio/recipes'
import { DomPresenter } from './presenters/dom'
import { buzz, setHaptics } from './ui/haptics'
import { gameStats } from './core/stats'
import { introWanted, setIntroWanted, showIntro } from './intro/launch'
import { DROP, ENTRY_KINGS, ENTRY_LANDS, entryDelay } from './presenters/entry'
import { marching } from './audio/entry'
import { checkAlarm, crumble } from './audio/alerts'
import { threatTo } from './audio/threat'
import { attention } from './ui/attention'
import { Tempo } from './transport/tempo'
import { afterGame, atStep, LADDER, START_STEP, type Form } from './transport/difficulty'
import { ChessClock, CONTROLS, formatClock, parseControl } from './core/clock'
import { tick, tickGap } from './audio/tick'
import type { GoreLevel, StyledPresenter, WeaponPack } from './presenters/types'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

document.title = GAME_NAME
mountShell() // moves the bar, board and settings form into the zest layout (ids and nodes are preserved)
document.querySelector('.bc-frame')!.appendChild($('backdrop'))
const strips = new Strips($('strip-top'), $('strip-bot'))
$('title').innerHTML = wordmark()

// One shared search worker for all games; warm it so the first real move is not a cold start.
const engine = createWorkerEngine()
void engine('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1)

// How fast this player moves (the AI keeps their rhythm) and how they have been doing against it.
const tempo = new Tempo()
const FORM_KEY = 'bc:form'
const loadForm = (): Form => {
  const f = JSON.parse(localStorage.getItem(FORM_KEY) ?? 'null') as Form | null
  return f && Number.isInteger(f.step) ? f : { step: START_STEP, streak: 0 }
}
let rated = false // this game counts toward the adaptive level

// ---- rating against the computer ----
const RATING_KEY = 'bc:rating'
const loadRating = (): Rating => {
  const r = JSON.parse(localStorage.getItem(RATING_KEY) ?? 'null') as Rating | null
  return r && Number.isFinite(r.value) ? r : NEW_RATING
}
let against: number | undefined // the AI's rating, while the game in hand counts
let ratingLine: [string, string] | undefined // what the last game did, for the result panel
function showRating() {
  const r = loadRating()
  $('rating').innerHTML = `<strong>${r.value}</strong><span>${games(r) ? `${r.wins} won \u00b7 ${r.draws} drawn \u00b7 ${r.losses} lost` : 'Finish a game against the AI to get rated'}</span>${provisional(r) ? '<em>Provisional until 10 games</em>' : ''}`
}
showRating()

// ---- appearance ----
for (const [id, st] of Object.entries(STYLES)) $<HTMLSelectElement>('look').add(new Option(st.label, id))
$<HTMLSelectElement>('board').add(new Option('Match style', 'match'))
for (const [id, b] of Object.entries(BOARDS)) $<HTMLSelectElement>('board').add(new Option(b.label, id))
$<HTMLSelectElement>('look').value = localStorage.getItem('bc:style') ?? 'marigold'
$<HTMLSelectElement>('theme').value = localStorage.getItem('bc:theme') ?? 'system'
$<HTMLSelectElement>('board').value = localStorage.getItem('bc:board') ?? 'match'
const paint = () => applyTheme($<HTMLSelectElement>('theme').value as Mode, $<HTMLSelectElement>('board').value as Board, $<HTMLSelectElement>('look').value as StyleId)
paint()
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint)

// ---- 3D end scene: lazy-loaded, played on the board when a game ends, before the cheers ----
const loadCine = () => import('./cine/finale')
/** Fetch the ending's code while the game is being played, so the end has nothing to wait for. */
const warmCine = () => { if ($<HTMLInputElement>('cine').checked) void loadCine().catch(() => {}) }
/** Cancels the ending if the player moves on while it is up. */
let scene: AbortController | undefined
const withRating = (s: ReturnType<typeof gameStats>) => (ratingLine ? { ...s, rows: [ratingLine, ...s.rows] } : s)
const cineOpts = () => ({
  orientation: mine,
  volume: $<HTMLInputElement>('sound').checked && !hushed() && extras() ? Number($<HTMLInputElement>('vol').value) / 100 : 0,
  stats: withRating(gameStats(game!.log, performance.now() - startedAt)),
})
/** The mating move was left for the ending to make. */
let handed = false
async function playScene(kind: 'end' | 'preview', onResult?: () => void) {
  if (!game) return
  scene?.abort()
  const mineNow = (scene = new AbortController())
  sfx.unlock()
  const c = await loadCine()
  const shown = kind === 'end' ? c.sceneFor(game.log, handed) : c.nextPreview()
  if (!shown || mineNow.signal.aborted) return
  music.duck(9_000)
  const { rematch } = await c.playCinematic({ ...cineOpts(), scene: shown }, sfx.context, mineNow.signal, onResult)
  if (rematch) void newGame()
}

const addMove = (san: string, captured: boolean) => {
  const li = document.createElement('li')
  li.textContent = san + (captured ? ' ☠' : '')
  $('moves').appendChild(li)
  li.scrollIntoView({ block: 'nearest' })
}

// ---- stepping back through the game. The game itself carries on; only the board shows the past. ----
let at: number | undefined // plies shown, while looking back
const pliesOf = () => (game?.log.filter((e) => e.kind === 'ply') ?? []) as PlyEvent[]
// ---- who is ahead: the backdrop leans that way, and the bar under the board says it without colour mood.
function showBalance(winner?: Color | 'draw') {
  const plies = pliesOf().slice(0, at)
  const last = plies[plies.length - 1]
  const score = winner ? (winner === 'draw' ? 0 : winner === 'w' ? 1 : -1) : last ? advantage(last.boardAfter, plies) : 0
  const shown = $<HTMLInputElement>('ahead').checked
  const bottom = shown ? (mine === 'w' ? score : -score) : 0 // towards the player at the bottom
  const root = document.documentElement.style
  root.setProperty('--lead-bottom', String(Math.max(0, bottom)))
  root.setProperty('--lead-top', String(Math.max(0, -bottom)))
  $('balance').hidden = !shown
  $('balance').dataset.near = mine
  $('balance').style.setProperty('--white', `${50 + score * 46}%`)
  $('balance').setAttribute('aria-label', Math.abs(score) < 0.12 ? 'Level' : `${score > 0 ? 'White' : 'Black'} is ahead`)
  $('backdrop').classList.toggle('check', !!last?.check && !winner)
  $('backdrop').hidden = !$<HTMLInputElement>('scenery').checked
}
for (const id of ['ahead', 'scenery']) $(id).addEventListener('change', () => showBalance())
function stepButtons() {
  showBalance()
  const total = pliesOf().length
  $<HTMLButtonElement>('prev').disabled = !total || at === 0
  $<HTMLButtonElement>('next').disabled = at === undefined
  $('live').hidden = at === undefined
  $('live').textContent = at === undefined ? '' : `${at ? `Move ${at} of ${total}` : 'Start'} \u00b7 back to now`
}
async function look(to: number | undefined) {
  const playing = game
  if (!playing || !presenter) return
  presenter.skip() // an animation in flight ends first, so it cannot paint over the past
  await new Promise((r) => setTimeout(r, 0))
  if (game !== playing) return
  const plies = pliesOf()
  at = to === undefined || to >= plies.length ? undefined : Math.max(0, to)
  if (at === undefined) presenter.review()
  else {
    const ev = at ? plies[at - 1] : undefined
    presenter.review({ board: ev?.boardAfter ?? boardOf(new Chess(), new Map(Object.entries(playing.roster.bySquare))), from: ev?.from, to: ev?.to })
  }
  stepButtons()
}
$('prev').addEventListener('click', () => void look((at ?? pliesOf().length) - 1))
$('next').addEventListener('click', () => { if (at !== undefined) void look(at + 1) })
$('live').addEventListener('click', () => void look(undefined))
window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') $('prev').click()
  else if (e.key === 'ArrowRight') $('next').click()
})

// ---- game review: offered only once a game is over ----
const progress = createProgress(localStorage)
const deck = trackedDeck(createDeck(deviceCards), progress)
let pack: Promise<Puzzle[]> | undefined
const loadPuzzles = () => (pack ??= fetch(`${import.meta.env.BASE_URL}puzzles.json`).then(async (r) => parsePool(await r.text()))
  .catch((e) => { console.warn('puzzles not loaded', e); pack = undefined; return [] }))
const kept = withDeck(createStore(deviceBackend), deck) // reviewing a game feeds the practice deck
// Every finished game is analysed straight away, so the review is ready, or on its way, when asked for.
const background = createBackgroundReview({
  engine: createLozza, nodes: 50_000,
  onBusy: (busy) => {
    const button = $('reviewbtn')
    button.toggleAttribute('data-busy', busy)
    button.querySelector('span')!.textContent = busy ? 'Reviewing' : 'Review'
  },
})
openMovesFromStatus($('boardbox'), $('movesbtn'))
const reviewing = createReviewController({
  button: $<HTMLButtonElement>('reviewbtn'), parent: document.body, store: background.store(kept),
  engine: background.engine,
  // The renderer's own pickMove, not the timed one: a retry says nothing about how fast you play.
  board: () => ({
    review: (past) => presenter?.review(past),
    setPosition: (b) => presenter?.setPosition(b),
    pick: (legal, turn, fen) => (Object.getPrototypeOf(presenter) as StyledPresenter).pickMove.call(presenter, legal, turn, fen),
  }),
  onBack: stacked,
  onOpen: () => {
    scene?.abort()
    at = undefined
    document.body.classList.add('reviewing-game')
    $<HTMLButtonElement>('prev').disabled = $<HTMLButtonElement>('next').disabled = true
    $('live').hidden = true
  },
  onClose: () => { document.body.classList.remove('reviewing-game'); stepButtons() },
})

// ---- practice: the deck of your own mistakes, on the same board ----
const practice = attachPractice({
  button: $<HTMLButtonElement>('practicebtn'), parent: document.body, deck, engine: createLozza,
  open: (d) => openSession({
    ...d, progress, puzzles: loadPuzzles,
    measure: async () => blundersPerGame(await kept.list()),
    latest: async () => (await deck.all()).sort((a, b) => b.added - a.added)[0],
    playOut: (fen) => void playOut(fen),
  }),
  board: {
    review: (past) => presenter?.review(past),
    setPosition: (b) => presenter?.setPosition(b),
    pick: (legal, turn, fen) => (Object.getPrototypeOf(presenter) as StyledPresenter).pickMove.call(presenter, legal, turn, fen),
    orient: (side) => presenter?.setOrientation(side),
  },
  game: {
    over: () => game?.log.at(-1)?.kind === 'gameover',
    started: () => !!game?.log.length,
    withFriend: () => $<HTMLSelectElement>('mode').value === 'peer',
    stop: () => { game?.stop(); presenter?.skip(); alerts.calm() },
    restart: () => void newGame(),
    restore: () => {
      presenter?.setOrientation(mine)
      const end = game?.log.at(-1)
      if (end) presenter?.setPosition(end.boardAfter)
    },
  },
  confirm: async () => (await sheet('Leave this game to practise?', [{ value: 'yes', label: 'Practise', note: 'This game ends here', tone: 'danger' }, { value: 'no', label: 'Keep playing' }])) === 'yes',
  tell: (message) => net(message),
  onBack: stacked,
  onOpen: () => {
    scene?.abort()
    at = undefined
    document.body.classList.add('reviewing-game')
    $<HTMLButtonElement>('prev').disabled = $<HTMLButtonElement>('next').disabled = true
    $('live').hidden = true
  },
  onClose: () => { document.body.classList.remove('reviewing-game'); stepButtons() },
})
// A new game, however it starts, puts both panels away.
// A game played out from a position has no standard start, so it is not offered for review.
let playingOut = false
const review = {
  gameOver: (done: Parameters<typeof reviewing.gameOver>[0]) => { if (!playingOut) reviewing.gameOver(done) },
  reset: () => { playingOut = false; practice.abandon(); reviewing.reset() },
}

/** The coach sits between the player and the board, against the computer only, and the game stops counting. */
function coached(view: StyledPresenter, mode: string): StyledPresenter {
  const box = $<HTMLInputElement>('coach')
  if (!box.checked || (mode !== 'ai-w' && mode !== 'ai-b')) return view
  rated = false
  against = undefined
  net('Coach on: this game does not count for your rating')
  const ticket = starting
  return coachPresenter(view, {
    enabled: () => box.checked,
    async ask(found) {
      const answer = await sheet(found === 'mate' ? 'Can they mate you now?' : 'What can they capture now?',
        [{ value: 'back', label: 'Take it back' }, { value: 'keep', label: 'Play it anyway' }])
      return ticket === starting && answer !== 'keep'
    },
  })
}

/** Carry on from a position out of your own games, against the computer, for practice. */
async function playOut(fen: string) {
  const ticket = ++starting
  review.reset()
  game?.stop()
  presenter?.skip()
  scene?.abort()
  await new Promise((r) => setTimeout(r, 60))
  if (ticket !== starting || !presenter) return
  playingOut = true
  const view = presenter
  const side = new Chess(fen).turn() as Color
  const depth = Number($<HTMLSelectElement>('depth').value) || 2
  $('moves').innerHTML = ''
  view.clearDecals()
  $<HTMLButtonElement>('resign').disabled = false
  alerts.calm()
  rated = false
  against = undefined
  ratingLine = undefined
  view.setOrientation(side)
  mine = side
  strips.reset(side, side === 'w' ? { w: 'You', b: 'AI' } : { w: 'AI', b: 'You' })
  net('Play it out: turn this position into a result')
  game = new Game({
    seats: { w: side === 'w' ? 'local' : 'remote', b: side === 'b' ? 'local' : 'remote' },
    presenter: view, startFen: fen, transport: new AITransport(depth, 0, engine, humanPace(Math.random, () => undefined, () => tempo.typical())),
  })
  at = undefined
  stepButtons()
  void game.run().catch((e) => console.error(e))
}
attachHintLadder(document.body, (ply) => {
  const record = kept.reviewed()
  const good = record?.review?.moves[ply - 1]?.better[0]?.pv[0]
  return record && good ? { fen: fensOf(record)[ply - 1]!, good } : undefined
})

// ---- renderer: swappable at runtime. Pixi is lazy-loaded so DOM-only players never download it. ----
type RendererKind = 'dom' | 'pixi' | 'rig'
let presenter: StyledPresenter | undefined
let currentRenderer: RendererKind | undefined

// ---- sound: procedural, no assets. Browsers need a user gesture before audio can start. ----
const sfx = new Sfx(RECIPES)
const music = new Music()
// The settings not saved elsewhere. Restored here, before anything reads them.
for (const id of ['mode', 'renderer', 'gore', 'pack', 'skipall', 'cine', 'scenery', 'ahead', 'entry', 'livefinish', 'coach']) {
  const el = $<HTMLInputElement | HTMLSelectElement>(id), key = `bc:set:${id}`
  const box = el instanceof HTMLInputElement
  const kept = localStorage.getItem(key)
  if (kept !== null) {
    if (box) el.checked = kept === 'on'
    else if (Array.from(el.options).some((o) => o.value === kept)) el.value = kept
  }
  el.addEventListener('change', () => {
    const value = box ? (el.checked ? 'on' : 'off') : el.value
    // A game with another device needs a live connection, so it is not a choice to reopen into.
    if (value !== 'peer') localStorage.setItem(key, value)
  })
}
const saved = JSON.parse(localStorage.getItem('bc:sound') ?? '{}') as { on?: boolean; vol?: number; music?: boolean; mvol?: number }
$<HTMLInputElement>('sound').checked = saved.on ?? true
$<HTMLInputElement>('vol').value = String(saved.vol ?? 70)
$<HTMLInputElement>('music').checked = saved.music ?? true
$<HTMLInputElement>('mvol').value = String(saved.mvol ?? 45)
let session: PeerSession | undefined // the line to another device, while there is one
// The master switch on the home screen: everything, just the sounds of play, or nothing.
type Loudness = 'all' | 'moves' | 'off'
const LOUD_KEY = 'bc:loudness'
let loudness: Loudness = (['all', 'moves', 'off'] as const).find((l) => l === localStorage.getItem(LOUD_KEY)) ?? 'all'
/** Music, titles, the finish and other flourishes. */
const extras = () => loudness === 'all'
/** With a friend's phone beside us, one of the two can do the noise-making. Alerts and vibration are never hushed. */
const hushed = () => !!session && session.speakers !== 'both' && (session.speakers === 'host') !== session.host
const fromHere = (mineOrTheirs: string): Speakers => mineOrTheirs === 'both' ? 'both' : (mineOrTheirs === 'mine') === !!session?.host ? 'host' : 'guest'
function showSpeakers() {
  const field = $('speakers').closest<HTMLElement>('.field')
  if (field) field.hidden = !session
  if (session) $<HTMLSelectElement>('speakers').value = session.speakers === 'both' ? 'both' : hushed() ? 'theirs' : 'mine'
}
function syncAudio() {
  const gore = $<HTMLSelectElement>('gore').value
  document.documentElement.dataset.gore = gore
  sfx.enabled = $<HTMLInputElement>('sound').checked && loudness !== 'off'
  sfx.volume = Number($<HTMLInputElement>('vol').value) / 100
  sfx.pitch = gore === 'cartoon' ? 1.35 : 1 // cartoon plays higher and sillier
  sfx.level = gore === 'off' ? 0.5 : 1 // gore Off is the quiet mode
  sfx.syncVolume()
  music.enabled = $<HTMLInputElement>('music').checked && !hushed() && extras()
  music.volume = (Number($<HTMLInputElement>('mvol').value) / 100) * 0.9
  music.syncVolume()
  localStorage.setItem('bc:sound', JSON.stringify({ on: $<HTMLInputElement>('sound').checked, vol: Math.round(sfx.volume * 100), music: $<HTMLInputElement>('music').checked, mvol: Number($<HTMLInputElement>('mvol').value) }))
}
syncAudio()
function showLoudness() {
  for (const b of Array.from($('soundlevel').querySelectorAll('button'))) b.setAttribute('aria-checked', String(b.dataset.level === loudness))
}
showLoudness()
$('soundlevel').addEventListener('click', (e) => {
  const next = (e.target as HTMLElement).closest('button')?.dataset.level as Loudness | undefined
  if (!next) return
  loudness = next
  localStorage.setItem(LOUD_KEY, next)
  showLoudness()
  sfx.unlock()
  if (next !== 'all') sfx.stop()
  syncAudio()
  if (next === 'all') music.start()
  if (next !== 'off') sfx.play('move') // say what was chosen
})
$<HTMLSelectElement>('look').addEventListener('change', () => {
  localStorage.setItem('bc:style', $<HTMLSelectElement>('look').value)
  paint()
  if (currentRenderer !== 'dom') presenter?.setOrientation(mine)
})
$<HTMLSelectElement>('theme').addEventListener('change', () => { localStorage.setItem('bc:theme', $<HTMLSelectElement>('theme').value); paint() })
$<HTMLSelectElement>('board').addEventListener('change', () => {
  localStorage.setItem('bc:board', $<HTMLSelectElement>('board').value)
  paint()
  if (currentRenderer !== 'dom') presenter?.setOrientation(mine) // canvas boards have to be redrawn
})
for (const ev of ['pointerdown', 'keydown'] as const) window.addEventListener(ev, () => { sfx.unlock(); music.unlock() }, { once: true, capture: true })
for (const id of ['sound', 'vol', 'gore', 'music', 'mvol']) $(id).addEventListener('input', syncAudio)

const alerts = attention(sfx, GAME_NAME, () => $<HTMLInputElement>('alerts').checked && $<HTMLInputElement>('sound').checked && loudness !== 'off')

function applySettings(p: StyledPresenter) {
  p.tempo = Number($<HTMLSelectElement>('tempo').value)
  // Time the player's own thinking, discounting any stretch spent on another tab or app.
  const pick = p.pickMove.bind(p)
  p.pickMove = async (legal, turn, fen) => {
    const since = performance.now()
    let away = document.hidden
    const left = () => { away ||= document.hidden }
    document.addEventListener('visibilitychange', left)
    try {
      const move = await pick(legal, turn, fen)
      alerts.calm()
      if (Number(fen.split(' ')[5]) > 2) tempo.add(performance.now() - since, away)
      return move
    } finally {
      document.removeEventListener('visibilitychange', left)
    }
  }
  p.gore = $<HTMLSelectElement>('gore').value as GoreLevel
  p.pack = $<HTMLSelectElement>('pack').value as WeaponPack
  p.alwaysSkip = $<HTMLInputElement>('skipall').checked
  p.handOver = () => (handed = $<HTMLInputElement>('livefinish').checked && $<HTMLInputElement>('cine').checked && !$<HTMLInputElement>('skipall').checked)
  p.onPly = (ev) => {
    handed = false
    if (at !== undefined) { at = undefined; p.review() } // a new move: back to now to watch it
    if ($<HTMLSelectElement>('mode').value !== 'hot' && ev.mover !== mine && !ev.mate) {
      const threat = threatTo(ev.boardAfter, mine)
      if (threat >= 0.2) music.duck(2000) // let the dread be heard
      alerts.call(threat)
    }
    if (ev.mate) buzz('mate'); addMove(ev.san, !!ev.captured); strips.ply(ev); stepButtons(); music.update(moodOf(ev)) // soundtrack follows who is winning + how close the end is
  }
  p.onCue = (id) => {
    if (id === 'stop') sfx.stop()
    else if (id.startsWith('gameover:')) {
      // gameover:<result>:<whitePieces>:<blackPieces>
      const [, res, wn, bn] = id.split(':') as [string, 'w' | 'b' | 'draw', string, string]
      const w = Number(wn) || 0, b = Number(bn) || 0
      at = undefined
      stepButtons()
      showBalance(res)
      strips.over(res)
      const mode = $<HTMLSelectElement>('mode').value
      review.gameOver({
        log: game!.log,
        start: boardOf(new Chess(), new Map(Object.entries(game!.roster.bySquare))),
        sides: mode === 'hot' ? ['w', 'b'] : [mine],
        opponent: mode === 'hot' ? 'Hot-seat' : mode === 'peer' ? 'Friend' : 'AI',
      })
      alerts.calm()
      if (against !== undefined) {
        const next = rate(loadRating(), against, res === 'draw' ? 0.5 : res === mine ? 1 : 0)
        against = undefined
        localStorage.setItem(RATING_KEY, JSON.stringify(next))
        ratingLine = ['Your rating', `${next.value} (${next.change >= 0 ? '+' : ''}${next.change})`]
        showRating()
      }
      if (rated) {
        rated = false
        localStorage.setItem(FORM_KEY, JSON.stringify(afterGame(loadForm(), res === 'draw' ? 0.5 : res === mine ? 1 : 0)))
      }
      const end = () => hushed() || !extras() ? undefined : music.end(res, res === 'w' ? { winners: w, losers: b } : res === 'b' ? { winners: b, losers: w } : { winners: w, losers: b })
      // The 3D scene (if on) goes first; the crowd and fanfare land when the viewer comes back to the board.
      $<HTMLButtonElement>('resign').disabled = true
      if ($<HTMLInputElement>('cine').checked && !$<HTMLInputElement>('skipall').checked) {
        let cheered = false // the crowd lands with the result, or on the way out if that never showed
        const cheer = () => { if (!cheered) { cheered = true; end() } }
        void playScene('end', cheer).catch((e) => console.error(e)).finally(cheer)
      }
      else end()
    }
    else if (id === 'check') { music.duck(1800); if (!hushed()) sfx.run(checkAlarm); buzz('check') }
    else if (id === 'crumble') { if (!hushed()) sfx.run(crumble); buzz('blunt') }
    else {
      if (!hushed()) sfx.play(id)
      if (id.startsWith('atk:')) { music.duck(1500); buzz(/smash|cleave/.test(id) ? 'blunt' : /shoot|pin|smite/.test(id) ? 'arrow' : 'blade') }
      else if (id.startsWith('death:')) buzz('fall')
    }
  }
}

async function useRenderer(kind: RendererKind) {
  let next: StyledPresenter
  if (kind === 'dom') next = new DomPresenter()
  else {
    const { PixiPresenter } = await import('./presenters/pixi')
    const px = new PixiPresenter()
    // 'rig' = Pixi + the paper-doll character provider (the provider is the swappable part).
    if (kind === 'rig') {
      // Soldier sprites; the drawn paper-doll if their files cannot load.
      px.provider = await (await import('./rig/pixi/soldiers')).createSoldierProvider()
        .catch(async (e) => { console.warn('soldier sprites unavailable', e); return new (await import('./rig/pixi/paperdoll')).PaperDollProvider() })
    }
    next = px
  }
  if (presenter) { game?.stop(); presenter.destroy() }
  presenter = undefined
  applySettings(next)
  await next.init($('game'))
  presenter = next
  currentRenderer = kind
}

const net = (text: string, bad = false) => {
  $('net').textContent = text
  $('net').classList.toggle('bad', bad)
}

let game: Game | undefined
let mine: Color = 'w' // the side this device plays (not used in hot-seat)
let startedAt = 0

/** One tap from here to a game: find an opponent, then the inviter deals. */
function connectDevice(invited?: string) {
  openLobby((link, host, remote) => {
    session?.close()
    session = new PeerSession(link, host, ranked)
    session.onGame = (deal, transport) => {
      $<HTMLSelectElement>('mode').value = 'peer'
      void newGame({ deal, transport })
      if (deal.ranked) rankedNote()
    }
    session.onSpeakers = () => { syncAudio(); showSpeakers() }
    session.onLost = () => {
      session = undefined
      syncAudio()
      showSpeakers()
      net('The other device disconnected', true)
    }
    net('Connected')
    showSpeakers()
    session.deal($<HTMLSelectElement>('clock').value)
    // The inviter is asked once; either of you can change it later in Settings.
    // Two phones side by side share one set of speakers; over the internet there is nothing to ask.
    if (host && !remote) void askSpeakers(session)
  }, invited, () => void session?.sit())
}
let starting = 0

async function askSpeakers(line: PeerSession) {
  const answer = await sheet('Where should the game sound play?', [
    { value: 'both', label: 'Both phones' },
    { value: 'mine', label: 'Only this phone', note: "Your friend's stays quiet" },
    { value: 'theirs', label: "Only your friend's phone", note: 'This one stays quiet' },
  ], localStorage.getItem('bc:speakers') ?? 'both')
  if (!answer || session !== line) return
  localStorage.setItem('bc:speakers', answer)
  line.setSpeakers(fromHere(answer))
}
$<HTMLSelectElement>('speakers').addEventListener('change', (e) => session?.setSpeakers(fromHere((e.target as HTMLSelectElement).value)))

// Dev-only handles for tests/debugging in the browser console.
if (import.meta.env.DEV) Object.defineProperty(window, '__bc', { get: () => ({ presenter, game, music, sfx }) })

async function newGame(peer?: { deal: Deal; transport: Transport }) {
  // With another device, a new game is a rematch that the inviter deals.
  if (!peer && $<HTMLSelectElement>('mode').value === 'peer') {
    if (!session) return connectDevice()
    if (session.host) session.deal($<HTMLSelectElement>('clock').value)
    else net('Ask your friend to press New game for a rematch', true)
    return
  }
  const ticket = ++starting
  review.reset()
  game?.stop()
  presenter?.skip()
  scene?.abort()
  await new Promise((r) => setTimeout(r, 60))
  if (ticket !== starting) return
  const want = $<HTMLSelectElement>('renderer').value as RendererKind
  if (want !== currentRenderer) {
    await useRenderer(want)
    if (ticket !== starting) return
  }
  const view = presenter!
  $('moves').innerHTML = ''
  view.clearDecals()
  $<HTMLButtonElement>('resign').disabled = false
  net('')
  alerts.calm()

  const mode = $<HTMLSelectElement>('mode').value
  const level = $<HTMLSelectElement>('depth').value
  const depth = Number(level) || 2
  const adaptive = level === 'adaptive'
  const rung = loadForm().step
  const aiName = adaptive ? `AI \u00b7 Adaptive ${rung + 1}/${LADDER.length}` : `AI \u00b7 ${['Easy', 'Normal', 'Hard'][depth - 1] ?? 'Normal'}`
  rated = false
  against = undefined
  ratingLine = undefined
  let seats: Record<Color, Seat> = { w: 'local', b: 'local' }
  let transport: Transport | undefined
  let seed = (Math.random() * 2 ** 32) >>> 0
  let history: MoveMsg[] | undefined
  let orientation: Color = 'w'
  let tc = $<HTMLSelectElement>('clock').value
  let clock: ChessClock | undefined

  if (peer) {
    const { deal } = peer
    transport = peer.transport
    seed = deal.seed
    tc = deal.tc // the inviter's control, whatever our own setting says
    orientation = deal.color
    seats = { w: deal.color === 'w' ? 'local' : 'remote', b: deal.color === 'b' ? 'local' : 'remote' }
    net(`You are ${deal.color === 'w' ? 'White' : 'Black'}`)
  } else if (mode !== 'hot') {
    const human: Color = mode === 'ai-b' ? 'b' : 'w'
    seats = { w: human === 'w' ? 'local' : 'remote', b: human === 'b' ? 'local' : 'remote' }
    transport = new AITransport(depth, 0, adaptive ? atStep(engine, rung) : engine, humanPace(Math.random, (fen) => clock?.remaining(fen.split(' ')[1] as Color), () => tempo.typical()))
    rated = adaptive
    against = AI_RATINGS[adaptive ? rung : LEVEL_RUNG[depth] ?? 5]
    orientation = human
  }
  view.setOrientation(orientation)
  mine = orientation
  const you = `You \u00b7 ${loadRating().value}`
  const names: Record<Color, string> = mode === 'hot' ? { w: 'White', b: 'Black' }
    : mode === 'peer' ? (orientation === 'w' ? { w: 'You', b: 'Friend' } : { w: 'Friend', b: 'You' })
    : orientation === 'w' ? { w: you, b: aiName } : { w: aiName, b: you }
  strips.reset(orientation, names)
  music.start() // fresh, quiet, undecided opening; it builds with the game
  const control = parseControl(tc)
  if (control) clock = new ChessClock(control)
  game = new Game({ seats, presenter: coached(view, mode), transport, seed, history, clock, peer: !!peer })
  startedAt = performance.now()
  setTimeout(warmCine, 2000)
  for (const ev of game.log) if (ev.kind === 'ply') { addMove(ev.san, !!ev.captured); strips.ply(ev) }
  at = undefined
  stepButtons()
  void game.run().catch((e) => console.error(e))
  marchOn(view)
}

// The armies drop into place over about a second. It never holds up the game: the board already
// takes moves, White's first move is off the clock, and a touch lands everything at once. Rematches
// in quick succession go without.
let marched = -Infinity
function marchOn(view: StyledPresenter) {
  const quick = performance.now() - marched < 20_000
  marched = performance.now()
  if (quick || !$<HTMLInputElement>('entry').checked || $<HTMLInputElement>('skipall').checked || game!.log.length > 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const land = view.enter(entryDelay, DROP)
  // The pieces are part of play, so they are heard on "Moves & captures" too.
  let landed = false
  if (!hushed()) void sfx.ready().then((ok) => { if (ok && !landed) sfx.run(marching(ENTRY_LANDS, ENTRY_KINGS)) })
  const now = () => { landed = true; land(); sfx.stop() }
  $('game').addEventListener('pointerdown', now, { once: true, capture: true })
  setTimeout(() => $('game').removeEventListener('pointerdown', now, { capture: true }), ENTRY_KINGS + DROP)
}

$('new').addEventListener('click', () => void newGame())
$('friend').addEventListener('click', () => connectDevice())

for (const c of CONTROLS) $<HTMLSelectElement>('clock').add(new Option(c.label, c.id))
$<HTMLSelectElement>('clock').value = localStorage.getItem('bc:clock') ?? ''
$<HTMLSelectElement>('clock').addEventListener('change', (e) => {
  localStorage.setItem('bc:clock', (e.target as HTMLSelectElement).value)
  void newGame()
})

// Clock faces and the time-pressure tick. The rules live in core; this only shows and sounds them.
let nextTick = 0
setInterval(() => {
  const c = game?.clock
  if (!c) return strips.clocks(undefined, null)
  const { w, b, running } = c.state()
  const gap = running ? tickGap(running === 'w' ? w : b, c.control.base) : undefined
  strips.clocks({ w: formatClock(w), b: formatClock(b) }, gap ? running : null)
  if (!gap || performance.now() < nextTick) return
  nextTick = performance.now() + gap
  const urgent = (running === 'w' ? w : b) < 10_000
  if (!hushed() && extras()) sfx.run(tick(urgent))
  if (urgent) buzz('step')
}, 100)

// Resigning asks first, so a stray thumb cannot lose the game.
$('resign').addEventListener('click', async () => {
  const playing = game
  if (!playing) return
  const answer = await sheet('Resign this game?', [{ value: 'yes', label: 'Resign', note: 'The other side wins', tone: 'danger' }, { value: 'no', label: 'Keep playing' }])
  if (answer !== 'yes' || game !== playing) return
  const mode = $<HTMLSelectElement>('mode').value
  // Hot-seat: whoever is to move gives up. Otherwise it is always your own side.
  const side: Color = mode === 'hot' ? (playing.chess.turn() as Color) : mine
  playing.resign(side)
})

$<HTMLInputElement>('haptics').checked = localStorage.getItem('bc:haptics') !== 'off'
setHaptics($<HTMLInputElement>('haptics').checked)
$<HTMLInputElement>('haptics').addEventListener('change', (e) => {
  const on = (e.target as HTMLInputElement).checked
  localStorage.setItem('bc:haptics', on ? 'on' : 'off')
  setHaptics(on)
  if (on) buzz('unarmed')
})
$('cinepreview').addEventListener('click', () => void playScene('preview').catch((e) => console.error(e)))
$<HTMLSelectElement>('mode').addEventListener('change', (e) => {
  if ((e.target as HTMLSelectElement).value === 'peer') return connectDevice()
  closeLobby()
  session?.close()
  session = undefined
  syncAudio()
  showSpeakers()
  void newGame()
})
$<HTMLSelectElement>('gore').addEventListener('change', (e) => {
  if (presenter) presenter.gore = (e.target as HTMLSelectElement).value as GoreLevel
})
$<HTMLSelectElement>('pack').addEventListener('change', (e) => {
  if (presenter) presenter.pack = (e.target as HTMLSelectElement).value as WeaponPack
})
$<HTMLInputElement>('skipall').addEventListener('change', (e) => {
  if (presenter) presenter.alwaysSkip = (e.target as HTMLInputElement).checked
})
$<HTMLSelectElement>('renderer').addEventListener('change', () => void newGame())

// Choices that should still be there next time.
for (const [id, key] of [['tempo', 'bc:tempo'], ['depth', 'bc:level']] as const) {
  const el = $<HTMLSelectElement>(id)
  const kept = localStorage.getItem(key)
  if (kept && Array.from(el.options).some((o) => o.value === kept)) el.value = kept
  el.addEventListener('change', () => {
    localStorage.setItem(key, el.value)
    if (id === 'depth') void newGame()
    else if (presenter) presenter.tempo = Number(el.value)
  })
}
$<HTMLInputElement>('alerts').checked = localStorage.getItem('bc:alerts') !== 'off'
$<HTMLInputElement>('alerts').addEventListener('change', (e) => {
  const on = (e.target as HTMLInputElement).checked
  localStorage.setItem('bc:alerts', on ? 'on' : 'off')
  if (!on) alerts.calm()
})
// A tab that goes into the background mid-animation must not hold up the game.
document.addEventListener('visibilitychange', () => { if (document.hidden) presenter?.skip() })

// ?renderer=pixi preselects the renderer (handy for sharing a link or testing).
const qr = new URLSearchParams(location.search).get('renderer')
if (qr === 'pixi' || qr === 'dom' || qr === 'rig') $<HTMLSelectElement>('renderer').value = qr
for (const el of Array.from($('settings').querySelectorAll('select'))) dress(el)
showSpeakers()

// An invite link: in the address bar on the web, handed over by Android in the app.
const appLink = (window as unknown as { bcLink?: { take(): string } }).bcLink
const invitation = wordsFrom(appLink?.take() || decodeURIComponent(location.hash.slice(1)))
if (invitation && location.hash) history.replaceState(null, '', location.pathname + location.search)
;(window as unknown as { __join: (words: string) => void }).__join = (words) => { const w = wordsFrom(words); if (w) connectDevice(w) }

// The studio titles first, when wanted; the game (and its clock) starts once they are over.
const soundOn = () => $<HTMLInputElement>('sound').checked && extras()
$<HTMLInputElement>('intro').checked = introWanted()
$<HTMLInputElement>('intro').addEventListener('change', (e) => setIntroWanted((e.target as HTMLInputElement).checked))
$('introplay').addEventListener('click', () => void showIntro(soundOn()).then(() => { $<HTMLInputElement>('intro').checked = introWanted() }))
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
// Someone who was invited goes straight to the board: a friend is waiting.
const opening = introWanted() && !still && !invitation ? showIntro(soundOn()) : Promise.resolve()
void opening.then(async () => {
  $<HTMLInputElement>('intro').checked = introWanted()
  await newGame()
  if (invitation) connectDevice(invitation)
  else void offerUpdate()
  catchUp()
})
