/** Opening chronicle. Copy is the locked mythic-chronicle draft. */

export const FLAG_PROLOGUE_PENDING = 'prologue:pending'
export const FLAG_PROLOGUE_SEEN = 'prologue:seen'
export const FLAG_CODEX_EXILUS = 'codex:exilus'
export const LANDING_STORAGE_KEY = 'rpg-natura-landed-from-prologue'

export const CODEX_ID = 'exilus'
export const CODEX_TITLE = 'The Isolation of Exilus'

export const CRAWL_MS = 150_000
export const AUDIO_FADE_MS = 8_000
export const SKIP_FADE_MS = 400
export const HINT_MS = 3_000
export const CROSSFADE_MS = 1_800
export const BLACK_HOLD_MS = 1_800
export const SKIP_HOLD_MS = 900

export const PRELUDE_SRC = '/audio/prelude.wav'

export interface ProloguePlate {
  id: string
  roman: string
  title: string
  src: string
  startMs: number
  body: string
}

/**
 * Slow open against a 2:30 Prelude: plate 1 long, 2–3 in the next window,
 * the split held, Exilus into silence. Last still stays up as the wav fades.
 */
export const PROLOGUE_PLATES: ProloguePlate[] = [
  {
    id: 'nameless',
    roman: 'I',
    title: 'Nameless',
    src: '/prologue/nameless.svg',
    startMs: 0,
    body: 'In the first dark there was one hunger, and it had no name. It ate the sky until even prayer had nothing left to hold.',
  },
  {
    id: 'light',
    roman: 'II',
    title: 'Light',
    src: '/prologue/light.svg',
    startMs: 40_000,
    body: 'From that wound a second will was born, and it was Light. Where the Nameless took, Light named, and the world learned the shape of day.',
  },
  {
    id: 'war',
    roman: 'III',
    title: 'War',
    src: '/prologue/war.svg',
    startMs: 56_000,
    body: 'They fought for thirteen days that did not end at dusk. Cities burned in colours no living eye has seen again.',
  },
  {
    id: 'split',
    roman: 'IV',
    title: 'Split',
    src: '/prologue/split.svg',
    startMs: 80_000,
    body: 'When the war broke, the world broke with it. Nekrit. Nochtis. Dalia. Three continents, three silences, and the sea between them like a scar.',
  },
  {
    id: 'exilus',
    roman: 'V',
    title: 'Exilus',
    src: '/prologue/exilus.svg',
    startMs: 120_000,
    body: 'Exilus drifted alone, emptied of nations, kept by old stone and older beasts. Twenty years after the Arc was struck, a ship finds the docks.',
  },
]

export function plateAt(elapsedMs: number): number {
  let index = 0
  for (let i = 0; i < PROLOGUE_PLATES.length; i++) {
    if (elapsedMs >= PROLOGUE_PLATES[i].startMs) index = i
  }
  return index
}

export function prologueIsPending(flags: Record<string, boolean> | undefined): boolean {
  return flags?.[FLAG_PROLOGUE_PENDING] === true && flags?.[FLAG_PROLOGUE_SEEN] !== true
}

export function hasExilusCodex(flags: Record<string, boolean> | undefined): boolean {
  return flags?.[FLAG_CODEX_EXILUS] === true
}
