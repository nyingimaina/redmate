// A direct line to one other device. Whatever carries it (WebRTC, a local socket), it moves text.
export interface Link {
  send(text: string): void
  close(): void
  onText?: (text: string) => void
  onClose?: () => void
}

/** Two ends in one process, for tests. */
export function linkPair(): [Link, Link] {
  const make = () => ({ open: true }) as Link & { open: boolean; peer: Link & { open: boolean } }
  const a = make(), b = make()
  a.peer = b; b.peer = a
  for (const end of [a, b]) {
    end.send = (text) => { if (end.open) setTimeout(() => end.peer.onText?.(text), 0) }
    end.close = () => { if (!end.open) return; end.open = end.peer.open = false; setTimeout(() => { end.onClose?.(); end.peer.onClose?.() }, 0) }
  }
  return [a, b]
}
