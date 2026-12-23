// Ranked play on this device: the switch, the game counter, and the one recorder.
import { Ranked } from '../rank/live'
import { deviceStore } from '../rank/store'
import { send, sendPending, standings } from '../rank/board'
import { openLeaderboard } from './leaderboard'
import { playerName } from './lobby'

const ON = 'bc:ranked', COUNT = 'bc:rankcount'
export const rankedWanted = () => localStorage.getItem(ON) === 'on'
export const setRankedWanted = (on: boolean) => localStorage.setItem(ON, on ? 'on' : 'off')

export const ranked = new Ranked(
  deviceStore,
  {
    wanted: rankedWanted,
    name: playerName,
    nextNumber: () => Number(localStorage.getItem(COUNT) ?? 0) + 1,
    used: (n) => localStorage.setItem(COUNT, String(n)),
  },
  (id, record) => void send(deviceStore, id, record).catch(() => {}),
)

export const showLeaderboard = () => openLeaderboard(async () => {
  const me = (await ranked.player()).id
  return { me, list: await standings(deviceStore, me) }
})

/** Sends on anything that could not be published last time. */
export const catchUp = () => void sendPending(deviceStore).catch(() => {})

export function rankedNote() {
  const note = document.createElement('div')
  note.className = 'ranked-note'
  note.setAttribute('role', 'status')
  note.textContent = 'Ranked game: it will be published'
  document.body.appendChild(note)
  setTimeout(() => note.remove(), 4500)
}
