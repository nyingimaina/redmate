// The page shell: jattac's ZestResponsiveLayout gives us a settings side pane that is a slide-over on
// phones and a docked pane on desktop. The game itself is plain DOM, so React only owns the frame:
// existing nodes (board, bar, settings form) are moved into it and keep their ids and listeners.
import { createElement, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { ZestLayoutThemeProvider, ZestResponsiveLayout } from 'jattac.libs.web.zest-responsive-layout'

const MOBILE_PX = 768

/** Renders an existing DOM node as the content of a React element. */
function Host({ node, className }: { node: HTMLElement; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const host = ref.current
    if (!host) return
    host.appendChild(node)
    return () => { if (node.parentNode === host) host.removeChild(node) }
  }, [node])
  return createElement('div', { ref, className })
}

function Shell({ bar, game, settings }: { bar: HTMLElement; game: HTMLElement; settings: HTMLElement }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const gear = document.getElementById('gear')!
    const toggle = () => setOpen(o => !o)
    // On a phone the pane covers the board, so starting a game should get it out of the way.
    const newGame = () => { if (window.innerWidth < MOBILE_PX) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    gear.addEventListener('click', toggle)
    document.getElementById('new')!.addEventListener('click', newGame)
    window.addEventListener('keydown', esc)
    return () => { gear.removeEventListener('click', toggle); window.removeEventListener('keydown', esc) }
  }, [])
  useEffect(() => { document.getElementById('gear')!.setAttribute('aria-expanded', String(open)) }, [open])
  return createElement(
    ZestLayoutThemeProvider, { theme: 'dark' },
    createElement(
      ZestResponsiveLayout,
      {
        sidePaneWidth: 'min(360px, 92vw)',
        mobileBreakpointPx: MOBILE_PX,
        enableDesktopOverlay: false, // never dim the board
        enableBounceAnimation: false,
        className: 'bc-layout',
        sidePane: { visible: open, title: 'Settings', keepMounted: true, onClose: () => setOpen(false), content: createElement(Host, { node: settings }) },
      },
      createElement('div', { className: 'bc-frame' },
        createElement(Host, { node: bar }),
        createElement(Host, { node: game, className: 'bc-gamehost' })),
    ),
  )
}

export function mountShell() {
  const g = (id: string) => document.getElementById(id) as HTMLElement
  const root = createRoot(g('app'))
  flushSync(() => root.render(createElement(Shell, { bar: g('bar'), game: g('game'), settings: g('settings') })))
}
