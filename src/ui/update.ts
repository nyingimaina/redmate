// Copies installed from GitHub learn of new releases and can fetch them. Never forced: "Later" keeps
// quiet until the release after. Store builds report `allowed: false` and see nothing.
import { Capacitor, registerPlugin } from '@capacitor/core'
import { GAME_NAME, RELEASE_API } from '../config'
import { newer } from './version'

const Updater = registerPlugin<{ status(): Promise<{ version: string; allowed: boolean }>; install(o: { url: string }): Promise<void> }>('Updater')
const SKIP_KEY = 'bc:skipupdate'

export async function offerUpdate() {
  if (Capacitor.getPlatform() !== 'android') return
  try {
    const me = await Updater.status()
    if (!me.allowed) return
    const release = await (await fetch(RELEASE_API)).json() as { tag_name?: string; assets?: { name: string; browser_download_url: string }[] }
    const tag = release.tag_name
    const url = release.assets?.find((a) => a.name.endsWith('.apk'))?.browser_download_url
    if (!tag || !url || !newer(tag, me.version) || localStorage.getItem(SKIP_KEY) === tag) return

    const bar = document.createElement('div')
    bar.className = 'update-bar'
    bar.setAttribute('role', 'status')
    bar.innerHTML = '<span></span><button type="button" data-a="go">Update</button><button type="button" data-a="later">Later</button>'
    const text = bar.querySelector('span')!
    text.textContent = `${GAME_NAME} ${tag.replace(/^v/, '')} is ready`
    bar.querySelector<HTMLButtonElement>('[data-a=later]')!.onclick = () => { localStorage.setItem(SKIP_KEY, tag); bar.remove() }
    const go = bar.querySelector<HTMLButtonElement>('[data-a=go]')!
    go.onclick = async () => {
      go.disabled = true
      text.textContent = 'Downloading...'
      try { await Updater.install({ url }); text.textContent = 'Confirm the update when Android asks' }
      catch (e) { text.textContent = (e as Error).message }
      go.disabled = false
    }
    document.body.appendChild(bar)
  } catch { /* offline, or GitHub unreachable: try again next launch */ }
}
