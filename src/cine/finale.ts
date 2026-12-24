// Glue between the game and the 3D board. Kept apart from stage.ts so main.ts can lazy-load the
// whole 3D chunk through this one module.
import { previewScene } from './script'

export { sceneFor } from './script'
export { playCinematic } from './stage'

const SEEN = 'bc:preview'
/** Each press shows the next piece's finish. */
export function nextPreview() {
  const n = Number(localStorage.getItem(SEEN)) || 0
  localStorage.setItem(SEEN, String(n + 1))
  return previewScene(n)
}
