// The invite as a message a friend can act on, sent through the phone's share sheet where there is one.
import { Capacitor, registerPlugin } from '@capacitor/core'
import { DOWNLOAD_URL, GAME_NAME, PLAY_URL } from '../config'

const Nearby = registerPlugin<{ share(o: { text: string }): Promise<void> }>('Nearby')
const TAG = 'WTC1:'

/** The one-tap invitation: short enough to read out. */
export const linkText = (words: string) => `Play me at ${GAME_NAME}: ${PLAY_URL}#${words}`

export const inviteText = (code: string) =>
  `Play me at ${GAME_NAME}! Copy this whole message, open the game, tap Friend, then "I have an invite".\n${TAG}${code}\nNo game yet? Get it free for Android: ${DOWNLOAD_URL}`

export const replyText = (code: string) => `My reply for ${GAME_NAME} - copy this whole message and paste it in the game.\n${TAG}${code}`

/** Accepts the whole shared message or just the code. */
export function codeFrom(text: string) {
  return (text.match(new RegExp(`${TAG}([A-Za-z0-9_-]+)`))?.[1] ?? text).trim()
}

/** Returns how it went: shared through a sheet, or only copied. */
export async function share(text: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (Capacitor.getPlatform() === 'android') { await Nearby.share({ text }); return 'shared' }
    if (navigator.share) { await navigator.share({ text }); return 'shared' }
  } catch { /* cancelled or unsupported: fall back to the clipboard */ }
  try { await navigator.clipboard.writeText(text); return 'copied' } catch { return 'failed' }
}
