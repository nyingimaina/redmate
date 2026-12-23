// The leaderboard sheet. Names come from strangers, so they only ever go in as text.
import type { Standing } from '../rank/table'

export function openLeaderboard(load: () => Promise<{ me: string; list: Standing[] }>) {
  const root = document.createElement('div')
  root.className = 'lobby'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', 'Leaderboard')
  root.innerHTML = `<div class="box">
    <header><b>Leaderboard</b><button type="button" data-a="close" aria-label="Close">&#10005;</button></header>
    <p data-f="status" role="status">Gathering games...</p>
    <ol class="ranks"></ol>
    <p class="hint">Worked out on this phone from signed game records. "?" marks a rating still settling: under 10 games or 4 opponents.</p>
  </div>`
  document.body.appendChild(root)
  root.querySelector<HTMLButtonElement>('[data-a=close]')!.onclick = () => root.remove()
  const status = root.querySelector('[data-f=status]')!, list = root.querySelector('ol')!
  load().then(({ me, list: rows }) => {
    status.textContent = rows.length ? '' : 'No ranked games yet. Turn on ranked play and beat a friend.'
    list.append(...rows.slice(0, 100).map((s) => {
      const li = document.createElement('li'), name = document.createElement('span'), score = document.createElement('b'), note = document.createElement('small')
      name.textContent = s.id === me ? `${s.name} (you)` : `${s.name} #${s.id.slice(-4)}`
      score.textContent = `${s.rating.value}${s.provisional ? '?' : ''}`
      note.textContent = [`${s.rating.wins}W ${s.rating.draws}D ${s.rating.losses}L`, s.unfinished && `${s.unfinished} unfinished`, s.missing && `${s.missing} not seen`, s.doubled && 'records conflict', !s.linked && 'no link to you'].filter(Boolean).join(' · ')
      li.append(name, score, note)
      return li
    }))
  }, () => { status.textContent = 'Could not work out the leaderboard. Try again.' })
}
