// Phone vibration matched to what hit. Uses the web Vibration API (Android WebView and Chrome);
// where it does not exist (desktop, iOS) every call is a silent no-op.
export type Buzz = 'step' | 'blade' | 'polearm' | 'blunt' | 'arrow' | 'gun' | 'unarmed' | 'fall' | 'mate' | 'check'

/** [vibrate, pause, vibrate...] in milliseconds. */
export const PATTERNS: Record<Buzz, number[]> = {
  check: [70, 60, 70, 90, 220], // two sharp knocks and a long one
  step: [12],
  blade: [28],
  polearm: [40],
  blunt: [70, 45, 90],
  arrow: [22, 30, 22],
  gun: [110],
  unarmed: [55],
  fall: [45, 70, 25],
  mate: [90, 70, 90, 70, 180],
}

let enabled = true
export const setHaptics = (on: boolean) => { enabled = on; if (!on) navigator.vibrate?.(0) }
export function buzz(kind: Buzz) {
  if (enabled) navigator.vibrate?.(PATTERNS[kind])
}
