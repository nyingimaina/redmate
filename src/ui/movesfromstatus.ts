// On a phone the line under the board stands in for the Moves button. The renderer replaces that line, so listen above it.
export function openMovesFromStatus(around: HTMLElement, button: HTMLElement) {
  around.addEventListener('click', (e) => { if ((e.target as Element).closest('.bc-status')) button.click() })
}
