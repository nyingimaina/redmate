// The page shell: jattac's ZestResponsiveLayout gives us a settings side pane that is a slide-over on
// phones and a docked pane on desktop. The game itself is plain DOM, so React only owns the frame:
// existing nodes (board, bar, settings form) are moved into it and keep their ids and listeners.
import { createElement, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { ZestLayoutThemeProvider, ZestResponsiveLayout } from 'jattac.libs.web.zest-responsive-layout'
import ZestTabs from 'jattac.libs.web.zest-tabs'

import { closeSheet } from './sheet'
import { closeLobby } from './lobby'

const MOBILE_PX = 768

/** Renders an existing DOM node as the content of a React element. */
function Host({ node, className }: { node: HTMLElement; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const host = ref.current
    if (!host) return
    host.appendChild(node)
    // Park the node back in the hidden stage rather than detaching it: game code looks elements up by id.
    return () => { if (node.parentNode === host) document.getElementById('stage')?.appendChild(node) }
  }, [node])
  return createElement('div', { ref, className })
}

type Which = 'settings' | 'moves'

const TABS = [['game', 'Game'], ['look', 'Look'], ['scenes', 'Scenes'], ['sound', 'Sound'], ['you', 'You']].map(([value, label]) => ({ value: value!, label: label! }))
const TAB_KEY = 'bc:tab'

/** The settings form behind a row of tabs; the last one opened is remembered. */
function Settings({ node }: { node: HTMLElement }) {
  const [tab, setTab] = useState(() => {
    const kept = localStorage.getItem(TAB_KEY)
    return TABS.some((t) => t.value === kept) ? kept! : 'game'
  })
  const pick = (next: string) => { setTab(next); localStorage.setItem(TAB_KEY, next) }
  return createElement('div', { className: 'bc-settings', 'data-tab': tab },
    createElement('div', { className: 'bc-tabs' }, createElement(ZestTabs<string>, { items: TABS, activeValue: tab, onChange: pick, id: 'settings' })),
    createElement(Host, { node }))
}

interface Nodes { dock: HTMLElement; bar: HTMLElement; top: HTMLElement; game: HTMLElement; bottom: HTMLElement; settings: HTMLElement; moves: HTMLElement }

function Shell({ dock, bar, top, game, bottom, settings, moves }: Nodes) {
  // One pane, two faces: opening the other button swaps the content, the same button closes it.
  const [which, setWhich] = useState<Which | null>(null)
  const [last, setLast] = useState<Which>('settings')
  const read = () => (document.documentElement.dataset.theme === 'light' ? 'light' as const : 'dark' as const)
  const [theme, setTheme] = useState(read)
  useEffect(() => {
    const follow = () => setTheme(read())
    follow()
    window.addEventListener('bc:theme', follow)
    return () => window.removeEventListener('bc:theme', follow)
  }, [])
  const toggle = (w: Which) => setWhich(cur => { if (cur !== w) setLast(w); return cur === w ? null : w })
  const open = which !== null
  useEffect(() => {
    const gear = document.getElementById('gear')!
    const mv = document.getElementById('movesbtn')!
    const onGear = () => toggle('settings')
    const onMoves = () => toggle('moves')
    // On a phone the pane covers the board, so starting a game should get it out of the way.
    const newGame = () => { if (window.innerWidth < MOBILE_PX) setWhich(null) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setWhich(null) }
    gear.addEventListener('click', onGear)
    mv.addEventListener('click', onMoves)
    document.getElementById('new')!.addEventListener('click', newGame)
    window.addEventListener('keydown', esc)
    return () => { gear.removeEventListener('click', onGear); mv.removeEventListener('click', onMoves); window.removeEventListener('keydown', esc) }
  }, [])
  useEffect(() => {
    document.getElementById('gear')!.setAttribute('aria-expanded', String(which === 'settings'))
    document.getElementById('movesbtn')!.setAttribute('aria-expanded', String(which === 'moves'))
  }, [which])
  // Android's Back button (see MainActivity) asks here first: an open pane closes instead of the app.
  useEffect(() => {
    (window as unknown as { __back?: () => boolean }).__back = () => {
      if (closeSheet()) return true
      if (document.querySelector('.lobby')) { closeLobby(); return true }
      if (which === null) return false
      setWhich(null)
      return true
    }
  }, [which])
  const shown = which ?? last // keep the old face while the pane slides out
  return createElement(
    ZestLayoutThemeProvider, { theme },
    createElement(
      ZestResponsiveLayout,
      {
        sidePaneWidth: 'min(360px, 92vw)',
        mobileBreakpointPx: MOBILE_PX,
        enableDesktopOverlay: false, // never dim the board
        enableBounceAnimation: false,
        className: 'bc-layout',
        sidePane: { visible: open, title: shown === 'moves' ? 'Moves' : 'Settings', keepMounted: true, onClose: () => setWhich(null), content: shown === 'moves' ? createElement(Host, { node: moves }) : createElement(Settings, { node: settings }) },
      },
      createElement('div', { className: 'bc-frame' },
        createElement(Host, { node: bar }),
        createElement('div', { className: 'bc-playbox' },
          createElement('div', { className: 'bc-play' },
            createElement(Host, { node: top, className: 'bcl-top' }),
            createElement(Host, { node: game, className: 'bcl-board' }),
            createElement(Host, { node: bottom, className: 'bcl-bot' }))),
        createElement(Host, { node: dock, className: 'bc-dockbox' })),
    ),
  )
}

export function mountShell() {
  const g = (id: string) => document.getElementById(id) as HTMLElement
  const root = createRoot(g('app'))
  flushSync(() => root.render(createElement(Shell, { dock: g('dock'), bar: g('bar'), game: g('boardbox'), settings: g('settings'), moves: g('movelist'), top: g('strip-top'), bottom: g('strip-bot') })))
}
