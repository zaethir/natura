import type { Stats } from './stats'

export type ClassId = 'peddler' | 'troubadour' | 'bandit'

export interface ClassSkill {
  name: string
  description: string
}

export interface GameClass {
  id: ClassId
  name: string
  tagline: string
  playstyle: string
  damageType: 'Econ' | 'SP' | 'Melee'
  baseStats: Stats
  advantages: string[]
  skills: ClassSkill[]
}

export const CLASSES: Record<ClassId, GameClass> = {
  peddler: {
    id: 'peddler',
    name: 'Peddler',
    tagline: 'Merchant of the moss-road',
    playstyle: 'Extreme economy · High survivability · Modest damage',
    damageType: 'Econ',
    baseStats: {
      str: 6,
      agi: 7,
      toughness: 9,
      will: 8,
      speed: 6,
      luk: 12,
      hp: 28,
      sp: 14,
    },
    advantages: [
      '+30% gold when selling items to shops',
      '+10% rare item find rate from merchants',
      'Reduced aggro — enemies less likely to target you',
      'Sturdy pack — +15% max HP from gear bonuses',
    ],
    skills: [
      { name: 'Haggle', description: 'Lower shop prices for one purchase' },
      { name: 'Pocket Sand', description: 'Blind foe, raise evasion briefly' },
      { name: 'Liquidate', description: 'Convert junk into immediate gold' },
    ],
  },
  troubadour: {
    id: 'troubadour',
    name: 'Troubadour',
    tagline: 'Voice of the wandering wood',
    playstyle: 'Balanced economy · Spell support · Fragile frontline',
    damageType: 'SP',
    baseStats: {
      str: 7,
      agi: 8,
      toughness: 5,
      will: 11,
      speed: 8,
      luk: 9,
      hp: 22,
      sp: 28,
    },
    advantages: [
      '+20% quest gold and item rewards',
      '−10% shop buy prices',
      'High SP pool for frequent skill use',
      'Party-facing buffs scale with Will',
    ],
    skills: [
      { name: 'Soothing Melody', description: 'Restore HP to self or ally' },
      { name: 'Discordant Chord', description: 'SP damage that may confuse' },
      { name: 'Crescendo', description: 'Power buff — raise attack for several turns' },
    ],
  },
  bandit: {
    id: 'bandit',
    name: 'Bandit',
    tagline: 'Knife in the bracken',
    playstyle: 'Frontline bruiser · Traps · Item theft',
    damageType: 'Melee',
    baseStats: {
      str: 12,
      agi: 9,
      toughness: 11,
      will: 6,
      speed: 7,
      luk: 8,
      hp: 35,
      sp: 16,
    },
    advantages: [
      'Highest base HP and Toughness',
      '+10% physical damage with melee weapons',
      'Mug — chance to steal items after combat',
      'Can set traps before battle for bonus damage',
    ],
    skills: [
      { name: 'Ambush', description: 'Open fight with a heavy melee strike' },
      { name: 'Snare Trap', description: 'Damage and slow on the first turns' },
      { name: 'Mug', description: 'After victory, chance at extra monster loot' },
    ],
  },
}

export const CLASS_LIST: GameClass[] = Object.values(CLASSES)
