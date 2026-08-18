import { getItem } from './catalog'
import { addToInventory, bagCapacity, DEFAULT_BAG_CAPACITY, removeQty } from './inventory'
import type { EquipSlot, InventoryEntry } from './types'
import { EQUIP_SLOT_ORDER } from './types'
import type { Stats } from '../stats'
import { STAT_LABELS } from '../stats'

export type Equipment = Partial<Record<EquipSlot, InventoryEntry>>

export interface EquipResult {
  inventory: InventoryEntry[]
  equipment: Equipment
  error?: string
  equippedName?: string
  swappedName?: string
}

export function emptyEquipment(): Equipment {
  return {}
}

export function equipFromBag(
  inventory: InventoryEntry[],
  equipment: Equipment,
  uid: string,
  capacity = DEFAULT_BAG_CAPACITY,
): EquipResult {
  const pile = inventory.find((entry) => entry.uid === uid)
  if (!pile) return { inventory, equipment, error: 'That is not in the bag.' }

  const item = getItem(pile.itemId)
  if (!item?.slot) return { inventory, equipment, error: `The ${item?.name ?? 'item'} cannot be worn.` }

  const worn = equipment[item.slot]
  let nextBag = removeQty(inventory, uid, 1)
  const nextGear: Equipment = { ...equipment }

  if (worn) {
    const returned = addToInventory(nextBag, worn.itemId, worn.qty, bagCapacity(capacity))
    if (returned.leftover) {
      return { inventory, equipment, error: 'The satchel is too full to swap that out.' }
    }
    nextBag = returned.inventory
  }

  nextGear[item.slot] = {
    uid: pile.uid,
    itemId: pile.itemId,
    qty: 1,
    x: 0,
    y: 0,
    rotation: 0,
  }

  return {
    inventory: nextBag,
    equipment: nextGear,
    equippedName: item.name,
    swappedName: worn ? getItem(worn.itemId)?.name : undefined,
  }
}

export function unequipToBag(
  inventory: InventoryEntry[],
  equipment: Equipment,
  slot: EquipSlot,
  capacity = DEFAULT_BAG_CAPACITY,
): EquipResult {
  const worn = equipment[slot]
  if (!worn) return { inventory, equipment, error: 'Nothing is in that slot.' }

  const returned = addToInventory(inventory, worn.itemId, worn.qty, bagCapacity(capacity))
  if (returned.leftover) {
    return { inventory, equipment, error: 'The satchel is too full to take that off.' }
  }

  const nextGear: Equipment = { ...equipment }
  delete nextGear[slot]
  const item = getItem(worn.itemId)

  return {
    inventory: returned.inventory,
    equipment: nextGear,
    equippedName: item?.name,
  }
}

export function equippedSlots(equipment: Equipment): EquipSlot[] {
  return EQUIP_SLOT_ORDER.filter((slot) => equipment[slot])
}

export function wornBonusLine(equipment: Equipment | undefined): string {
  const totals: Partial<Record<keyof Stats, number>> = {}
  if (!equipment) return ''
  for (const worn of Object.values(equipment)) {
    if (!worn) continue
    const bonuses = getItem(worn.itemId)?.bonuses
    if (!bonuses) continue
    for (const [stat, value] of Object.entries(bonuses)) {
      if (!value) continue
      const key = stat as keyof Stats
      totals[key] = (totals[key] ?? 0) + value
    }
  }
  return Object.entries(totals)
    .filter(([, value]) => value)
    .map(([stat, value]) => {
      const label = STAT_LABELS[stat as keyof typeof STAT_LABELS] ?? stat
      return `${label} ${value! > 0 ? '+' : ''}${value}`
    })
    .join(' · ')
}

export function applyEquipmentBonuses(base: Stats, equipment: Equipment | undefined): Stats {
  const stats = { ...base }
  if (!equipment) return stats
  for (const worn of Object.values(equipment)) {
    if (!worn) continue
    const bonuses = getItem(worn.itemId)?.bonuses
    if (!bonuses) continue
    for (const [stat, value] of Object.entries(bonuses)) {
      if (!value) continue
      const key = stat as keyof Pick<Stats, 'str' | 'agi' | 'toughness' | 'will' | 'speed' | 'luk'>
      if (key in stats) stats[key] += value
    }
  }
  return stats
}
