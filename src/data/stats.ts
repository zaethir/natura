export type StatId =
  | 'str'
  | 'agi'
  | 'toughness'
  | 'will'
  | 'speed'
  | 'luk'
  | 'hp'
  | 'sp'

export interface Stats {
  str: number
  agi: number
  toughness: number
  will: number
  speed: number
  luk: number
  hp: number
  sp: number
}

export const STAT_LABELS: Record<StatId, string> = {
  str: 'Strength',
  agi: 'Agility',
  toughness: 'Toughness',
  will: 'Will',
  speed: 'Speed',
  luk: 'Luck',
  hp: 'HP',
  sp: 'SP',
}

export const STAT_DESCRIPTIONS: Record<StatId, string> = {
  str: 'Physical attack power',
  agi: 'Evasion and precision',
  toughness: 'Physical defense and vitality',
  will: 'Magical defense and focus',
  speed: 'Turn order in combat',
  luk: 'Drop rates, EXP, gold, and rare enemy chance',
  hp: 'Health points',
  sp: 'Skill points for abilities',
}

/**
 * What a core stat could plausibly reach at this level. The Character panel
 * fills its micro meters against this rather than a fixed ceiling, so a bar
 * stays informative from level 1 instead of sitting near-empty for hours.
 *
 * Base stats top out at 12, so level 1 caps at 15 and a Bandit's Strength
 * reads as most of the way full. Provisional until step 7 defines the real
 * levelling curve — change it here and every meter follows.
 */
export function statSoftCap(level: number): number {
  return 15 + Math.max(0, level - 1) * 2
}

export const CORE_STATS: StatId[] = [
  'str',
  'agi',
  'toughness',
  'will',
  'speed',
  'luk',
]

export const RESOURCE_STATS: StatId[] = ['hp', 'sp']
