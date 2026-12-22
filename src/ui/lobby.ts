// Finding an opponent, with as few taps as the platform allows. Nearby phones: tap a name, they tap
// Accept. Anything else: an invite code out, a reply code back.
import { invite, join } from '../net/webrtc'
import { findPlayers, nearbyAvailable } from '../net/nearby'
import type { Link } from '../net/link'
import { codeFrom, inviteText, replyText, share } from './share'

const NAME_KEY = 'bc:name'
let shut: (() => void) | undefined

export function playerName() {
  let n = localStorage.getItem(NAME_KEY)
  if (!n) { n = `Player ${10 + Math.floor(Math.random() * 90)}`; localStorage.setItem(NAME_KEY, n) }
  return n
}

export const closeLobby = () => shut?.()

export function openLobby(connected: (link: Link, host: boolean) => void) {
  closeLobby()
  const cleanups: (() => void)[] = []
  const root = document.createElement('div')
  root.className = 'lobby'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', 'Play another device')
  root.innerHTML = `<div class="box">
    <header><b>Play a friend</b><button type="button" data-a="close" aria-label="Close">&#10005;</button></header>
    <label>Your name <input data-f="name" maxlength="20"></label>
    <section data-s="nearby" hidden><h3>Nearby, on the same Wi-Fi or hotspot</h3><div data-f="players">Looking...</div><div data-f="ask"></div></section>
    <section><h3>With a code</h3>
      <div class="row"><button type="button" data-a="invite">Invite</button><button type="button" data-a="join">I have an invite</button></div>
      <textarea data-f="code" rows="3" hidden spellcheck="false"></textarea>
      <div class="row"><button type="button" data-a="go" hidden></button></div>
    </section>
    <p data-f="status" role="status"></p>
  </div>`
  document.body.appendChild(root)
  const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!
  const name = q<HTMLInputElement>('[data-f=name]'), box = q<HTMLTextAreaElement>('[data-f=code]'), go = q<HTMLButtonElement>('[data-a=go]')
  const say = (t: string) => { q('[data-f=status]').textContent = t }
  name.value = playerName()

  const close = () => {
    shut = undefined
    for (const c of cleanups.splice(0)) c()
    root.remove()
  }
  shut = close
  const done = (link: Link, host: boolean) => {
    cleanups.length = 0 // the line is in use now: nothing to cancel
    close()
    connected(link, host)
  }
  q('[data-a=close]').onclick = close

  // ---- nearby ----
  if (nearbyAvailable()) {
    q('[data-s=nearby]').hidden = false
    const players = q('[data-f=players]'), ask = q('[data-f=ask]')
    let search: Awaited<ReturnType<typeof findPlayers>> | undefined
    const look = async () => {
      await search?.stop()
      search = await findPlayers(name.value.trim() || playerName(), {
        players: (list) => {
          players.replaceChildren(...list.map((p) => {
            const b = document.createElement('button')
            b.type = 'button'; b.className = 'player'; b.textContent = p.name
            b.onclick = () => { say(`Asking ${p.name}...`); void search!.connect(p.id).catch((e) => say(e.message)) }
            return b
          }))
          if (!list.length) players.textContent = 'Looking...'
        },
        request: (who) => new Promise<boolean>((answer) => {
          const yes = document.createElement('button'), no = document.createElement('button')
          yes.textContent = `Play ${who}`; no.textContent = 'Not now'
          const reply = (a: boolean) => { ask.replaceChildren(); answer(a) }
          yes.onclick = () => reply(true); no.onclick = () => reply(false)
          ask.replaceChildren(yes, no)
        }),
        connected: done,
        failed: say,
      })
      if (shut !== close) await search.stop() // closed while we were starting
    }
    cleanups.push(() => void search?.stop())
    void look().catch((e) => say(`Nearby play unavailable: ${e.message}`))
    name.onchange = () => { localStorage.setItem(NAME_KEY, name.value.trim()); void look() }
  } else name.onchange = () => localStorage.setItem(NAME_KEY, name.value.trim())

  // ---- codes ----
  // Shows the message, opens the share sheet at once, and again whenever the message is tapped.
  const send = async (text: string, then: string) => {
    const offer = async () => {
      const how = await share(text)
      say(how === 'shared' ? then : how === 'copied' ? `Copied. ${then}` : `Copy the message below. ${then}`)
    }
    box.hidden = false; box.value = text; box.readOnly = true
    box.title = 'Tap to share'; box.onclick = () => void offer()
    await offer()
  }
  const paste = async () => {
    box.hidden = false; box.value = ''; box.readOnly = false; box.onclick = null; box.title = ''
    try { box.value = await navigator.clipboard.readText() } catch { /* they can paste by hand */ }
    box.focus()
  }
  const step = (label: string, run: () => Promise<void>) => {
    go.hidden = false; go.textContent = label
    go.onclick = () => void run().catch((e) => say(e.message || 'That code did not work'))
  }
  q('[data-a=invite]').onclick = async () => {
    say('Making your invite...')
    const inv = await invite()
    cleanups.push(inv.cancel)
    const sent = inviteText(inv.code)
    step('Paste their reply', async () => {
      await paste()
      const connect = async () => { say('Connecting...'); done(await inv.accept(codeFrom(box.value)), true) }
      if (box.value.trim() && box.value.trim() !== sent) await connect()
      else { box.value = ''; step('Connect', connect) }
    })
    await send(sent, 'Then paste their reply.')
  }
  q('[data-a=join]').onclick = async () => {
    const answer = async () => {
      say('Reading the invite...')
      const j = await join(codeFrom(box.value))
      cleanups.push(j.cancel)
      go.hidden = true
      void send(replyText(j.code), 'The game starts when they paste it.')
      done(await j.link, false)
    }
    await paste()
    if (box.value.trim()) await answer().catch(() => { say('Paste the invite here, then join.'); step('Join', answer) })
    else step('Join', answer)
  }
}
