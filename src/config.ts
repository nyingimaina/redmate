// Single source of truth for branding. Rename the game by editing ONLY this file:
// the HTML title, the on-page heading, and the relay server's log line all read from here.
export const GAME_NAME = 'Redmate'
export const GAME_TAGLINE = 'Chess where every capture is a finisher'

/** Where friends get the app. Fill in once it is on F-Droid or the Play Store; invites include it. */
export const DOWNLOAD_URL = 'https://github.com/nyingimaina/redmate/releases/latest'
/** Where the app looks for a newer release. */
export const RELEASE_API = 'https://api.github.com/repos/nyingimaina/redmate/releases/latest'
/** The game in a browser, where an invite link lands. */
export const PLAY_URL = 'https://nyingimaina.github.io/redmate/'
/** Store listings, offered to whoever opens an invite, once they exist. */
export const STORE_URLS: { label: string; url: string }[] = []
/** Shown in the opening titles. Spelled exactly like this. */
export const STUDIO_NAME = 'Story Nyingi Game Studios'
