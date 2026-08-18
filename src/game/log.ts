/** Kinds the message log understands. Colour is the only thing that changes. */
export type LogKind = 'system' | 'travel' | 'examine' | 'loot' | 'combat'

export type LogWriter = (kind: LogKind, text: string) => void

export interface FightRecap {
  foe: string
  result: 'victory' | 'flee' | 'defeat'
  line: string
}
