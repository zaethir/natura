import type { Stats } from '../stats'

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'fabled'

export type EquipSlot =
  | 'weapon'
  | 'offhand'
  | 'head'
  | 'body'
  | 'hands'
  | 'feet'
  | 'ring'
  | 'charm'

export const RARITY_LABELS: Record<Rarity, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  epic: 'Epic',
  fabled: 'Fabled',
}

export const EQUIP_SLOT_LABELS: Record<EquipSlot, string> = {
  weapon: 'Weapon',
  offhand: 'Offhand',
  head: 'Head',
  body: 'Body',
  hands: 'Hands',
  feet: 'Feet',
  ring: 'Ring',
  charm: 'Charm',
}

export const EQUIP_SLOT_ORDER: EquipSlot[] = [
  'weapon',
  'offhand',
  'head',
  'body',
  'hands',
  'feet',
  'ring',
  'charm',
]

export interface ItemDef {
  id: string
  name: string
  description: string
  glyph: string
  rarity: Rarity
  /** Max per pile. 1 means each copy is its own satchel object. */
  stack: number
  slot?: EquipSlot
  bonuses?: Partial<Pick<Stats, 'str' | 'agi' | 'toughness' | 'will' | 'speed' | 'luk'>>
  consumable?: boolean
  material?: boolean
  quest?: boolean
  key?: boolean
  /** Footprint for the later sized-grid tidy mode. Default 1x1. */
  satchelW?: number
  satchelH?: number
  /** Base Arc price in copper. Shops fall back to a rarity default when this is absent. */
  value?: number
  /** HP restored when used from the bag or in combat. */
  healHp?: number
  /** SP restored when used from the bag or in combat. */
  healSp?: number
}

/** One pile in the bag. Stackables share an entry; uniques each get their own. */
export interface InventoryEntry {
  uid: string
  itemId: string
  qty: number
  /** Satchel placement. Assigned on acquire, owned by the player after that. */
  x: number
  y: number
  rotation: number
}

/** One row in a container or drop table. Each row rolls its own d20. */
export interface LootEntry {
  itemId: string
  /** Inclusive faces that award this row. 1–20 is always. */
  faceMin: number
  faceMax: number
  /** Quantity dice, e.g. "1", "3", "1d2", "2d3+1". */
  qty: string
}
