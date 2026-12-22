import './style.css'
import { mountShell } from './ui/shell'
import { Strips } from './ui/strips'
import { GAME_NAME } from './config'
import { Game } from './core/game'
import type { Seat } from './core/game'
import type { Color, MoveMsg, PlyEvent, Transport } from './core/types'
import { AITransport } from './transport/ai'
import { createWorkerEngine } from './transport/workerEngine'
import { WebSocketTransport } from './transport/websocket'
import { Sfx } from './audio/engine'
import { moodOf } from './audio/mood'
import { Music } from './audio/music'
import { RECIPES } from './audio/recipes'
import { DomPresenter } from './presenters/dom'
import type { GoreLevel, StyledPresenter, WeaponPack } from './presenters/types'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

document.title = GAME_NAME
mountShell() // moves the bar, board and settings form into the zest layout (ids and nodes are preserved)
const strips = new Strips($('strip-top'), $('strip-bot'))
$('title').textContent = GAME_NAME

// One shared search worker for all games; warm it so the first real move is not a cold start.
const engine = createWorkerEngine()
void engine('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1)

// ---- 3D finishing scene (trial): lazy-loaded, plays after a checkmate and before the cheers ----
let mateEv: PlyEvent | undefined
const loadCine = () => import('./cine/finale')
const cineOpts = () => ({
  gore: $<HTMLSelectElement>('gore').value as GoreLevel,
  pack: $<HTMLSelectElement>('pack').value as WeaponPack,
  volume: $<HTMLInputElement>('sound').checked ? Number($<HTMLInputElement>('vol').value) / 100 : 0,
})
async function playScene(kind: 'mate' | 'preview') {
  if (!game) return
  const c = await loadCine()
  if (kind === 'mate' && !mateEv) return
  const spec = kind === 'mate' ? c.specForMate(mateEv!, game.roster, cineOpts()) : c.specForPreview(game.roster, cineOpts())
  sfx.unlock()
  music.duck(12000)
  await c.playCinematic(spec, sfx.context)
}

const addMove = (san: string, captured: boolean) => {
  const li = document.createElement('li')
  li.textContent = san + (captured ? ' ☠' : '')
  $('moves').appendChild(li)
  li.scrollIntoView({ block: 'nearest' })
}

// ---- renderer: swappable at runtime. Pixi is lazy-loaded so DOM-only players never download it. ----
type RendererKind = 'dom' | 'pixi' | 'rig'
let presenter: StyledPresenter | undefined
let currentRenderer: RendererKind | undefined

// ---- sound: procedural, no assets. Browsers need a user gesture before audio can start. ----
const sfx = new Sfx(RECIPES)
const music = new Music()
const saved = JSON.parse(localStorage.getItem('bc:sound') ?? '{}') as { on?: boolean; vol?: number; music?: boolean; mvol?: number }
$<HTMLInputElement>('sound').checked = saved.on ?? true
$<HTMLInputElement>('vol').value = String(saved.vol ?? 70)
$<HTMLInputElement>('music').checked = saved.music ?? true
$<HTMLInputElement>('mvol').value = String(saved.mvol ?? 45)
function syncAudio() {
  const gore = $<HTMLSelectElement>('gore').value
  sfx.enabled = $<HTMLInputElement>('sound').checked
  sfx.volume = Number($<HTMLInputElement>('vol').value) / 100
  sfx.pitch = gore === 'cartoon' ? 1.35 : 1 // cartoon plays higher and sillier
  sfx.level = gore === 'off' ? 0.5 : 1 // gore Off is the quiet mode
  sfx.syncVolume()
  music.enabled = $<HTMLInputElement>('music').checked
  music.volume = (Number($<HTMLInputElement>('mvol').value) / 100) * 0.9
  music.syncVolume()
  localStorage.setItem('bc:sound', JSON.stringify({ on: sfx.enabled, vol: Math.round(sfx.volume * 100), music: music.enabled, mvol: Number($<HTMLInputElement>('mvol').value) }))
}
syncAudio()
for (const ev of ['pointerdown', 'keydown'] as const) window.addEventListener(ev, () => { sfx.unlock(); music.unlock() }, { once: true, capture: true })
for (const id of ['sound', 'vol', 'gore', 'music', 'mvol']) $(id).addEventListener('input', syncAudio)

function applySettings(p: StyledPresenter) {
  p.gore = $<HTMLSelectElement>('gore').value as GoreLevel
  p.pack = $<HTMLSelectElement>('pack').value as WeaponPack
  p.alwaysSkip = $<HTMLInputElement>('skipall').checked
  p.onPly = (ev) => { if (ev.mate) { mateEv = ev; if ($<HTMLInputElement>('cine').checked) void loadCine() } addMove(ev.san, !!ev.captured); strips.ply(ev); music.update(moodOf(ev)) } // soundtrack follows who is winning + how close the end is
  p.onCue = (id) => {
    if (id === 'stop') sfx.stop()
    else if (id.startsWith('gameover:')) {
      // gameover:<result>:<whitePieces>:<blackPieces>
      const [, res, wn, bn] = id.split(':') as [string, 'w' | 'b' | 'draw', string, string]
      const w = Number(wn) || 0, b = Number(bn) || 0
      strips.over(res)
      const end = () => music.end(res, res === 'w' ? { winners: w, losers: b } : res === 'b' ? { winners: b, losers: w } : { winners: w, losers: b })
      // The 3D scene (if on) goes first; the crowd and fanfare land when the viewer comes back to the board.
      if (mateEv && $<HTMLInputElement>('cine').checked && !$<HTMLInputElement>('skipall').checked) void playScene('mate').catch((e) => console.error(e)).finally(end)
      else end()
    }
    else { sfx.play(id); if (id.startsWith('atk:')) music.duck(1500) }
  }
}

async function useRenderer(kind: RendererKind) {
  let next: StyledPresenter
  if (kind === 'dom') next = new DomPresenter()
  else {
    const { PixiPresenter } = await import('./presenters/pixi')
    const px = new PixiPresenter()
    // 'rig' = Pixi + the paper-doll character provider (the provider is the swappable part).
    if (kind === 'rig') px.provider = new (await import('./rig/pixi/paperdoll')).PaperDollProvider()
    next = px
  }
  if (presenter) { game?.stop(); presenter.destroy() }
  presenter = undefined
  applySettings(next)
  await next.init($('game'))
  presenter = next
  currentRenderer = kind
}

const wsUrl = () =>
  new URLSearchParams(location.search).get('ws') ?? `ws://${location.hostname || 'localhost'}:8787`

const net = (text: string, bad = false) => {
  $('net').textContent = text
  $('net').classList.toggle('bad', bad)
}

let game: Game | undefined
let starting = 0

// Dev-only handles for tests/debugging in the browser console.
if (import.meta.env.DEV) Object.defineProperty(window, '__bc', { get: () => ({ presenter, game, music, sfx }) })

async function newGame() {
  const ticket = ++starting
  game?.stop()
  presenter?.skip()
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
  mateEv = undefined
  net('')

  const mode = $<HTMLSelectElement>('mode').value
  const depth = Number($<HTMLSelectElement>('depth').value)
  let seats: Record<Color, Seat> = { w: 'local', b: 'local' }
  let transport: Transport | undefined
  let seed = (Math.random() * 2 ** 32) >>> 0
  let history: MoveMsg[] | undefined
  let orientation: Color = 'w'

  if (mode === 'online') {
    let room = $<HTMLInputElement>('room').value.trim().toLowerCase()
    if (!room) {
      room = Math.random().toString(36).slice(2, 6)
      $<HTMLInputElement>('room').value = room
    }
    if (!/^[a-z0-9-]{1,32}$/.test(room)) return net('Room: letters, digits, dashes', true)
    net('Connecting...')
    try {
      const j = await WebSocketTransport.connect(wsUrl(), room)
      if (ticket !== starting) return j.transport.close()
      const t = j.transport
      t.onState = (s) => s !== 'open' && net(s === 'reconnecting' ? 'Reconnecting...' : s === 'connecting' ? 'Connecting...' : '', s === 'reconnecting')
      const me = j.color === 'w' ? 'White' : 'Black'
      t.onOpponent = (c) => net(`Room ${room} · you: ${me} · ${c ? 'opponent here' : 'waiting for opponent'}`, !c)
      t.onError = (r) => net(r, true)
      net(`Room ${room} · you: ${me}`)
      transport = t
      seed = j.seed
      history = j.history
      orientation = j.color
      seats = { w: j.color === 'w' ? 'local' : 'remote', b: j.color === 'b' ? 'local' : 'remote' }
    } catch (e) {
      return net(`Online failed: ${(e as Error).message} (is the relay running at ${wsUrl()}?)`, true)
    }
  } else if (mode !== 'hot') {
    const human: Color = mode === 'ai-b' ? 'b' : 'w'
    seats = { w: human === 'w' ? 'local' : 'remote', b: human === 'b' ? 'local' : 'remote' }
    transport = new AITransport(depth, 250, engine)
    orientation = human
  }

  view.setOrientation(orientation)
  const names: Record<Color, string> = mode === 'hot' ? { w: 'White', b: 'Black' }
    : mode === 'online' ? (orientation === 'w' ? { w: 'You', b: 'Opponent' } : { w: 'Opponent', b: 'You' })
    : orientation === 'w' ? { w: 'You', b: `AI · ${['Easy', 'Normal', 'Hard'][depth - 1] ?? 'Normal'}` } : { w: `AI · ${['Easy', 'Normal', 'Hard'][depth - 1] ?? 'Normal'}`, b: 'You' }
  strips.reset(orientation, names)
  music.start() // fresh, quiet, undecided opening; it builds with the game
  game = new Game({ seats, presenter: view, transport, seed, history })
  for (const ev of game.log) if (ev.kind === 'ply') { addMove(ev.san, !!ev.captured); strips.ply(ev) }
  void game.run().catch((e) => console.error(e))
}

$('new').addEventListener('click', newGame)
$('cinepreview').addEventListener('click', () => void playScene('preview').catch((e) => console.error(e)))
$<HTMLSelectElement>('mode').addEventListener('change', (e) => {
  $('roomlbl').hidden = (e.target as HTMLSelectElement).value !== 'online'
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

// ?renderer=pixi preselects the renderer (handy for sharing a link or testing).
const qr = new URLSearchParams(location.search).get('renderer')
if (qr === 'pixi' || qr === 'dom' || qr === 'rig') $<HTMLSelectElement>('renderer').value = qr
void newGame()
