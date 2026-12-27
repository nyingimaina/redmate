// Bottom sheets and the controls that open them. The settings form keeps its real <select> elements
// (hidden), so everything that reads or listens to them carries on unchanged.
const open: (() => void)[] = []

/** Close the topmost sheet, if any (Back button, Escape). */
export function closeSheet() {
  const top = open[open.length - 1]
  top?.()
  return !!top
}
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && closeSheet()) e.stopImmediatePropagation()
}, true)

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: Element, text = '') => {
  const el = document.createElement(tag)
  el.className = cls
  el.textContent = text
  parent?.appendChild(el)
  return el
}

export interface Choice { value: string; label: string; note?: string; tone?: 'danger' }

/** A list of choices sliding up from the bottom. Resolves with the value, or null if dismissed. */
export function sheet(title: string, choices: Choice[], selected?: string): Promise<string | null> {
  return new Promise((resolve) => {
    const before = document.activeElement as HTMLElement | null
    const back = make('div', 'sheet-back', document.body)
    const box = make('div', 'sheet', back)
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-modal', 'true')
    box.setAttribute('aria-label', title)
    make('div', 'sheet-grip', box)
    make('div', 'sheet-title', box, title)
    const list = make('div', 'sheet-list', box)
    const done = (value: string | null) => {
      const at = open.indexOf(dismiss)
      if (at < 0) return
      open.splice(at, 1)
      back.classList.add('out')
      setTimeout(() => back.remove(), 180)
      before?.focus()
      resolve(value)
    }
    const dismiss = () => done(null)
    open.push(dismiss)
    for (const c of choices) {
      const row = make('button', `sheet-row${c.value === selected ? ' on' : ''}${c.tone ? ` ${c.tone}` : ''}`, list)
      row.type = 'button'
      const text = make('span', 'sheet-text', row)
      make('b', '', text, c.label)
      if (c.note) make('small', '', text, c.note)
      make('span', 'sheet-tick', row, c.value === selected ? '\u2713' : '')
      row.addEventListener('click', () => done(c.value))
    }
    back.addEventListener('pointerdown', (e) => { if (e.target === back) dismiss() })
    ;(list.querySelector<HTMLElement>('.on') ?? list.firstElementChild as HTMLElement | null)?.focus()
  })
}

/** Run `refresh` whenever the select changes, including when code assigns its value. */
function watch(select: HTMLSelectElement, refresh: () => void) {
  const native = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!
  Object.defineProperty(select, 'value', { get: () => native.get!.call(select), set: (v: string) => { native.set!.call(select, v); refresh() } })
  select.addEventListener('change', refresh)
}

function choose(select: HTMLSelectElement, value: string) {
  if (value === select.value) return
  select.value = value
  select.dispatchEvent(new Event('input', { bubbles: true }))
  select.dispatchEvent(new Event('change', { bubbles: true }))
}

/** Replace a select's look: up to three choices sit side by side, more open a bottom sheet. */
export function dress(select: HTMLSelectElement) {
  const label = select.closest('label')
  if (!label) return
  const title = label.firstChild?.textContent?.trim() ?? ''
  const options = () => Array.from(select.options)
  const row = make('div', 'field')
  if (label.title) row.title = label.title
  make('span', 'field-name', row, title)
  label.replaceWith(row)
  select.hidden = true
  row.appendChild(select)

  if (select.dataset.ui === 'segments') {
    const group = make('div', 'segments', row)
    group.setAttribute('role', 'radiogroup')
    group.setAttribute('aria-label', title)
    const buttons = options().map((o) => {
      const b = make('button', '', group, o.text)
      b.type = 'button'
      b.setAttribute('role', 'radio')
      b.addEventListener('click', () => choose(select, o.value))
      return [o.value, b] as const
    })
    const refresh = () => { for (const [v, b] of buttons) b.setAttribute('aria-checked', String(v === select.value)) }
    watch(select, refresh)
    refresh()
    return
  }
  const button = make('button', 'picker', row)
  button.type = 'button'
  const refresh = () => { button.textContent = select.selectedOptions[0]?.text ?? ''; button.setAttribute('aria-label', `${title}: ${button.textContent}`) }
  button.addEventListener('click', () => void sheet(title, options().map((o) => ({ value: o.value, label: o.text })), select.value)
    .then((v) => { if (v !== null) choose(select, v) }))
  watch(select, refresh)
  refresh()
}

/** Put something other than a sheet in line for Back and Escape; returns the way out of the line. */
export function stacked(dismiss: () => void) {
  open.push(dismiss)
  return () => {
    const at = open.indexOf(dismiss)
    if (at >= 0) open.splice(at, 1)
  }
}
