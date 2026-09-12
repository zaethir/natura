/** Opening chronicle. Quoted copy only; no titles on the crawl. */

export const FLAG_PROLOGUE_PENDING = 'prologue:pending'
export const FLAG_PROLOGUE_SEEN = 'prologue:seen'
export const FLAG_CODEX_EXILUS = 'codex:exilus'
export const LANDING_STORAGE_KEY = 'rpg-natura-landed-from-prologue'

export const CODEX_ID = 'exilus'
export const CODEX_TITLE = 'The Origins of Exilus'

/** 14px/s after the first speed-up, then +20%. */
export const SCROLL_PX_PER_SEC = 16.8

export type PrologueFxId = 'glitch' | 'burst' | 'rip' | 'flames'

export const PROLOGUE_FX: Array<{
  id: PrologueFxId
  phrase: string
  delayMs: number
  durationMs: number
}> = [
  { id: 'glitch', phrase: 'benevolent entity', delayMs: 9400, durationMs: 1650 },
  {
    id: 'burst',
    phrase: 'a new god being born from their conviction, the God of Light',
    delayMs: 7280,
    durationMs: 560,
  },
  { id: 'rip', phrase: 'was ripped apart.', delayMs: 7200, durationMs: 1400 },
  { id: 'flames', phrase: 'a terrible war', delayMs: 5350, durationMs: 10_000 },
]
export const AUDIO_FADE_IN_DELAY_MS = 10_000
export const AUDIO_FADE_IN_MS = 4_000
export const AUDIO_FADE_OUT_DELAY_MS = 10_000
export const AUDIO_FADE_MS = 8_000
export const SKIP_FADE_MS = 400
export const HINT_MS = 3_000
export const CROSSFADE_MS = 1_800
export const POST_FADE_HOLD_MS = 1_800
export const SKIP_HOLD_MS = 900
export const LINE_FADE_MS = 3_200
export const LINE_HOLD_MS = 1_600
export const FIGURE_FADE_MS = 1_400
export const FIGURE_HOLD_MS = 1_800
export const FIGURE_OPACITY = 0.38
export const CLOSE_OUT_MS = 1_400

export const PRELUDE_SRC = '/audio/prelude.wav'
export const PROLOGUE_SFX: Record<PrologueFxId, string> = {
  glitch: '/audio/glitch.mp3',
  burst: '/audio/camera-flash.mp3',
  rip: '/audio/paper-rip.mp3',
  flames: '/audio/fire-whoosh.mp3',
}
export const EPILOGUE_LINE = 'Perhaps, that knowledge is yours to discover.'

export interface ProloguePlate {
  id: string
  src: string
  paragraphs: string[]
}

export const PROLOGUE_PLATES: ProloguePlate[] = [
  {
    id: 'utopia',
    src: '/prologue/nameless.svg',
    paragraphs: [
      'Thousands of years ago, the lands of Exilus were a verdant utopia. All the races lived in harmony, having never known suffering under the watchful eye of a nameless, ancient god. This god watched over Exilus ensuring its prosperity. But, the god became restless, not satisfied with just these lands and turned its ever watchful eye towards other realms. This spark of greed started a downward spiral into madness and what was once a benevolent entity became something more sinister.',
    ],
  },
  {
    id: 'light',
    src: '/prologue/light.svg',
    paragraphs: [
      "The races of Exilus were not blind to these changes and slowly became more desperate and destitute, their fervent prayers remaining unanswered. Yet they continued to pray for hundreds of years as the land's prosperity waned. Crops wilted and died as the rain slowly stopped falling. Widespread droughts swept across the land, all plants and trees withered away and most animal species became extinct, leaving Exilus a desolate wasteland. Eventually the tides slowed and lost their strength, the ocean becoming strangely still and the wind blew only in a whisper.",
      "The land was on the verge of complete death, but the last remaining people's prayers were finally answered, a new god being born from their conviction, the God of Light. The nameless god was furious, coveting the dominion of Exilus for itself and, driven by greed, attacked the God of Light with the full force of its mighty power.",
    ],
  },
  {
    id: 'three',
    src: '/prologue/war.svg',
    paragraphs: [
      'A great battle raged for thirteen days and thirteen nights, but, the God of Light being freshly born into this world, did not have the strength to prevail and was defeated, never to be seen again. The nameless one, having expended too much energy in its eagerness, was ripped apart.',
      'The god was ripped into three pieces. Into the first piece went malice and intent for destruction, in the second went all consuming greed and into the last went benevolence. These fragments floated through the void of space and all throughout the known universe for what seemed like an eternity, warping, changing. After 3000 years, the gods we now know as Nekrit, Nochtis and Dalia were born from the fragments of life left behind by the nameless god.',
    ],
  },
  {
    id: 'isolation',
    src: '/prologue/exilus.svg',
    paragraphs: [
      'The birth of these new gods revitalised the land, allowing new races to flourish, but the peace was not to be - the three gods with their different motivations could not exist in harmony. Nochtis and Nekrit, though they had their own lands, desired Exilus as well, leading to a terrible war between them.',
      'Dalia, the strongest of the three; largely due to the size of her dominion, was able to hold off the forces of Nochtis and Nekrit for hundreds of years, but at a terrible cost. This conflict led to widespread devastation across the lands. Massive tsunamis, continent-splitting earthquakes, floods that covered entire continents and other unspeakable disasters wracked the land of Exilus.',
      'Exactly what happened to the peoples of Exilus during this time or how the land became isolated by a mysterious and magical force is unknown; the knowledge has been lost to time.',
    ],
  },
]

export function prologueIsPending(flags: Record<string, boolean> | undefined): boolean {
  return flags?.[FLAG_PROLOGUE_PENDING] === true && flags?.[FLAG_PROLOGUE_SEEN] !== true
}

export function hasExilusCodex(flags: Record<string, boolean> | undefined): boolean {
  return flags?.[FLAG_CODEX_EXILUS] === true
}
