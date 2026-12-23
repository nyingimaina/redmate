// Finding an opponent, with as few taps as the platform allows. Nearby phones: tap a name, they tap
// Accept. Anyone with internet: one link, one tap. No internet: a code out, a reply code back.
import { Capacitor } from '@capacitor/core'
import { invite, join } from '../net/webrtc'
import { meetAsGuest, meetAsHost, type Meeting } from '../net/meet'
import { newWords, spoken, wordsFrom } from '../net/words'
import { DOWNLOAD_URL, STORE_URLS } from '../config'
import { rankedWanted, setRankedWanted, showLeaderboard } from './ranked'
import { findPlayers, nearbyAvailable } from '../net/nearby'
import type { Link } from '../net/link'
import { codeFrom, inviteText, linkText, replyText, share } from './share'

const NAME_KEY = 'bc:name'
let shut: (() => void) | undefined

export function playerName() {
  let n = localStorage.getItem(NAME_KEY)
  if (!n) { n = `Player ${10 + Math.floor(Math.random() * 90)}`; localStorage.setItem(NAME_KEY, n) }
  return n
}

export const closeLobby = () => shut?.()

/** `invited`: the words from a link someone tapped. */
export function openLobby(connected: (link: Link, host: boolean, remote: boolean) => void, invited?: string, rankedChanged?: () => void) {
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
    <section data-s="link"><h3>Anywhere with internet</h3>
      <div class="row"><button type="button" data-a="send">Send an invite link</button></div>
      <p data-f="words" class="words" hidden></p>
      <div class="row"><input data-f="typed" placeholder="Or type the words you were given" autocapitalize="off" autocomplete="off" spellcheck="false"><button type="button" data-a="enter">Join</button></div>
    </section>
    <section data-s="invited" hidden><h3>You are invited</h3>
      <p data-f="theirs" class="words"></p>
      <div class="row" data-f="ways"></div>
      <p class="get" data-f="get"></p>
    </section>
    <label class="ranked"><input type="checkbox" data-f="ranked"> <span>Ranked game. If you both tick this, your names and moves are published to the public leaderboard and cannot be taken back.</span></label>
    <div class="row"><button type="button" data-a="board">Leaderboard</button></div>
    <p data-f="status" role="status"></p>
    <details><summary>No internet? Use a code</summary>
      <div class="row"><button type="button" data-a="invite">Invite</button><button type="button" data-a="join">I have an invite</button></div>
      <textarea data-f="code" rows="3" hidden spellcheck="false"></textarea>
      <div class="row"><button type="button" data-a="go" hidden></button></div>
    </details>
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
  const done = (link: Link, host: boolean, remote = false) => {
    cleanups.length = 0 // the line is in use now: nothing to cancel
    close()
    connected(link, host, remote)
  }
  q('[data-a=close]').onclick = close
  const rank = q<HTMLInputElement>('[data-f=ranked]')
  rank.checked = rankedWanted()
  rank.onchange = () => { setRankedWanted(rank.checked); rankedChanged?.() }
  q('[data-a=board]').onclick = () => { close(); showLeaderboard() }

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

  // ---- links ----
  let meeting: Meeting | undefined
  const meet = (next: Meeting, host: boolean) => {
    meeting?.cancel()
    meeting = next
    cleanups.push(next.cancel)
    next.link.then((link) => { if (shut === close) done(link, host, true); else link.close() }, (e) => { if (meeting === next) say(e.message) })
  }
  const knock = (words: string) => {
    say('Finding your friend...')
    meet(meetAsGuest(words), false)
  }
  q('[data-a=send]').onclick = async () => {
    const words = newWords(), shown = q('[data-f=words]')
    shown.hidden = false
    shown.textContent = spoken(words)
    say('Waiting for your friend. Keep this open.')
    meet(meetAsHost(words), true)
    const offer = async () => { if ((await share(linkText(words))) === 'copied') say('Link copied. Send it, then keep this open.') }
    shown.title = 'Tap to share again'
    shown.onclick = () => void offer()
    await offer()
  }
  q('[data-a=enter]').onclick = () => {
    const words = wordsFrom(q<HTMLInputElement>('[data-f=typed]').value)
    if (words) knock(words)
    else say('Those words are not an invite. Check the spelling.')
  }
  if (invited) {
    q('[data-s=link]').hidden = q('details').hidden = true
    q('[data-s=invited]').hidden = false
    q('[data-f=theirs]').textContent = spoken(invited)
    const ways = q('[data-f=ways]')
    const way = (label: string, go: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = go; ways.append(b) }
    const inBrowser = !Capacitor.isNativePlatform()
    if (inBrowser && /android/i.test(navigator.userAgent)) {
      // The app if they have it; the download page if they do not.
      way('Open in the app', () => { location.href = `intent://join/${invited}#Intent;scheme=redmate;package=com.storynyingi.redmate;S.browser_fallback_url=${encodeURIComponent(DOWNLOAD_URL)};end` })
      way('Play here', () => { ways.replaceChildren(); knock(invited) })
    } else knock(invited)
    if (inBrowser) {
      for (const { label, url } of [{ label: 'Get the Android app', url: DOWNLOAD_URL }, ...STORE_URLS]) {
        const a = document.createElement('a'); a.href = url; a.textContent = label; a.target = '_blank'; a.rel = 'noopener'
        q('[data-f=get]').append(a)
      }
    }
  }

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
