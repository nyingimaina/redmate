// Tiny relay: rooms of two seats, server-side move validation, full move history kept
// per room so a dropped client can rejoin and catch up. No accounts, no database.
//
//   C->S {t:'join', room, token?}          S->C {t:'joined', color, seed, token, moves, opponent}
//   C->S {t:'move', move, n}               S->C {t:'move', move, n}          (to the other seat)
//                                          S->C {t:'opp', connected}
//                                          S->C {t:'error', reason}
import { randomUUID } from 'node:crypto'
import { Chess } from 'chess.js'
import { WebSocketServer, WebSocket } from 'ws'
import { GAME_NAME } from '../src/config'

type Color = 'w' | 'b'
interface Move { from: string; to: string; promotion?: string; finisherId?: string }
interface Room {
  chess: Chess
  moves: Move[]
  seed: number
  tokens: Partial<Record<Color, string>>
  sockets: Partial<Record<Color, WebSocket>>
  touched: number
}

const rooms = new Map<string, Room>()
const ROOM_RE = /^[a-z0-9-]{1,32}$/
const SQ_RE = /^[a-h][1-8]$/

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')
const send = (ws: WebSocket | undefined, msg: unknown) => {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg))
}

function sanitize(m: any): Move | null {
  if (!m || typeof m !== 'object' || !SQ_RE.test(m.from) || !SQ_RE.test(m.to)) return null
  const out: Move = { from: m.from, to: m.to }
  if (typeof m.promotion === 'string' && /^[qrbn]$/.test(m.promotion)) out.promotion = m.promotion
  if (typeof m.finisherId === 'string' && /^\d{1,2}\.\d{1,2}$/.test(m.finisherId)) out.finisherId = m.finisherId
  return out
}

export async function startServer(port = 8787, host = '127.0.0.1') {
  const wss = new WebSocketServer({ port, host, maxPayload: 2048 })
  await new Promise<void>((res, rej) => { wss.once('listening', () => res()); wss.once('error', rej) })

  wss.on('connection', (ws) => {
    let room: Room | undefined
    let color: Color | undefined
    ;(ws as any).alive = true
    ws.on('pong', () => ((ws as any).alive = true))

    ws.on('message', (raw) => {
      let msg: any
      try { msg = JSON.parse(raw.toString()) } catch { return }

      if (msg.t === 'join' && !room) {
        const name = String(msg.room ?? '')
        if (!ROOM_RE.test(name)) return send(ws, { t: 'error', reason: 'bad room code' })
        let r = rooms.get(name)
        if (!r) {
          r = { chess: new Chess(), moves: [], seed: (Math.random() * 2 ** 32) >>> 0, tokens: {}, sockets: {}, touched: Date.now() }
          rooms.set(name, r)
        }
        // Reclaim a seat by token, else take a free one (random side for the first player).
        let c: Color | undefined = (['w', 'b'] as Color[]).find((x) => msg.token && r!.tokens[x] === msg.token)
        if (!c) {
          const free = (['w', 'b'] as Color[]).filter((x) => !r!.tokens[x])
          if (!free.length) return send(ws, { t: 'error', reason: 'room full' })
          c = free.length === 2 ? (Math.random() < 0.5 ? 'w' : 'b') : free[0]!
          r.tokens[c] = randomUUID()
        }
        send(r.sockets[c], { t: 'error', reason: 'seat taken over by a new connection' })
        r.sockets[c]?.close()
        r.sockets[c] = ws
        room = r
        color = c
        r.touched = Date.now()
        send(ws, { t: 'joined', color: c, seed: r.seed, token: r.tokens[c], moves: r.moves, opponent: !!r.sockets[other(c)] })
        send(r.sockets[other(c)], { t: 'opp', connected: true })
        return
      }

      if (msg.t === 'move' && room && color) {
        const m = sanitize(msg.move)
        const n = Number(msg.n)
        if (!m) return send(ws, { t: 'error', reason: 'malformed move' })
        if (n <= room.moves.length) return // duplicate resend after reconnect: idempotent
        if (n !== room.moves.length + 1) return send(ws, { t: 'error', reason: 'out of order' })
        if (room.chess.turn() !== color) return send(ws, { t: 'error', reason: 'not your turn' })
        try {
          room.chess.move({ from: m.from, to: m.to, promotion: m.promotion })
        } catch {
          return send(ws, { t: 'error', reason: 'illegal move' })
        }
        room.moves.push(m)
        room.touched = Date.now()
        send(room.sockets[other(color)], { t: 'move', move: m, n })
      }
    })

    ws.on('close', () => {
      if (room && color && room.sockets[color] === ws) {
        delete room.sockets[color]
        send(room.sockets[other(color)], { t: 'opp', connected: false })
      }
    })
  })

  const timer = setInterval(() => {
    for (const ws of wss.clients) {
      if (!(ws as any).alive) { ws.terminate(); continue }
      ;(ws as any).alive = false
      ws.ping()
    }
    const cutoff = Date.now() - 6 * 3600_000 // forget rooms idle for 6h
    for (const [k, r] of rooms) if (r.touched < cutoff && !r.sockets.w && !r.sockets.b) rooms.delete(k)
  }, 30_000)
  timer.unref()

  return {
    port: (wss.address() as { port: number }).port,
    close: () => new Promise<void>((res) => { clearInterval(timer); for (const c of wss.clients) c.terminate(); wss.close(() => res()) }),
  }
}

// Run directly: `npm run server` (HOST=0.0.0.0 to allow LAN/phone testing).
if (process.argv[1] && /server[\\/]index\.ts$/.test(process.argv[1])) {
  const port = Number(process.env.PORT ?? 8787)
  const host = process.env.HOST ?? '127.0.0.1'
  const s = await startServer(port, host)
  console.log(`${GAME_NAME} relay on ws://${host}:${s.port}`)
}
