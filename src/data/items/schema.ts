import type { EquipSlot, ItemDef, Rarity } from './types'
import { EQUIP_SLOT_LABELS } from './types'

export const ITEM_ID_PATTERN = /^[a-z][a-z0-9_]*$/

export const RARITY_OPTIONS: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'fabled']

export const BONUS_STATS = ['str', 'agi', 'toughness', 'will', 'speed', 'luk'] as const
export type BonusStat = (typeof BONUS_STATS)[number]

export type ItemTemplateId = 'blank' | 'weapon' | 'consumable' | 'material' | 'key' | 'quest'

export const ITEM_TEMPLATES: { id: ItemTemplateId; label: string; hint: string }[] = [
  { id: 'blank', label: 'Blank', hint: 'Empty form, fill everything yourself' },
  { id: 'weapon', label: 'Weapon', hint: 'Stack 1, weapon slot' },
  { id: 'consumable', label: 'Consumable', hint: 'Stack 20, usable' },
  { id: 'material', label: 'Material', hint: 'Stack 50, crafting fodder' },
  { id: 'key', label: 'Key', hint: 'Stack 1, unlocks something' },
  { id: 'quest', label: 'Quest', hint: 'Stack 1, story item' },
]

export const SLOT_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'None — not equipment' },
  ...Object.entries(EQUIP_SLOT_LABELS).map(([value, label]) => ({ value, label })),
]

export function slugifyItemId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!slug) return 'item'
  if (/^[0-9]/.test(slug)) return `item_${slug}`
  return slug
}

export function itemFromTemplate(kind: ItemTemplateId): ItemDef {
  const base: ItemDef = {
    id: '',
    name: '',
    description: '',
    glyph: '·',
    rarity: 'common',
    stack: 1,
  }

  switch (kind) {
    case 'weapon':
      return { ...base, glyph: '🪵', slot: 'weapon' }
    case 'consumable':
      return { ...base, glyph: '🍖', stack: 20, consumable: true }
    case 'material':
      return { ...base, glyph: '🌿', stack: 50, material: true }
    case 'key':
      return { ...base, glyph: '🔑', rarity: 'uncommon', key: true }
    case 'quest':
      return { ...base, glyph: '📜', rarity: 'uncommon', quest: true }
    default:
      return base
  }
}

export function duplicateItem(source: ItemDef, id: string, name: string): ItemDef {
  return {
    ...structuredClone(source),
    id,
    name,
  }
}

export function normalizeItem(raw: unknown): ItemDef {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Item file is not an object.')
  }

  const data = raw as Record<string, unknown>
  const id = String(data.id ?? '').trim()
  if (!ITEM_ID_PATTERN.test(id)) {
    throw new Error(`Invalid item id "${id}". Use lowercase letters, numbers, and underscores.`)
  }

  const rarity = RARITY_OPTIONS.includes(data.rarity as Rarity) ? (data.rarity as Rarity) : 'common'
  const stack = Math.max(1, Math.floor(Number(data.stack) || 1))
  const slot = typeof data.slot === 'string' && data.slot in EQUIP_SLOT_LABELS ? (data.slot as EquipSlot) : undefined

  const bonuses: ItemDef['bonuses'] = {}
  if (data.bonuses && typeof data.bonuses === 'object') {
    const source = data.bonuses as Record<string, unknown>
    for (const stat of BONUS_STATS) {
      const value = Number(source[stat])
      if (Number.isFinite(value) && value !== 0) bonuses[stat] = value
    }
  }

  const satchelW = Math.floor(Number(data.satchelW) || 0)
  const satchelH = Math.floor(Number(data.satchelH) || 0)
  const value = Math.floor(Number(data.value) || 0)
  const healHp = Math.floor(Number(data.healHp) || 0)
  const healSp = Math.floor(Number(data.healSp) || 0)

  return {
    id,
    name: String(data.name ?? id).trim() || id,
    description: String(data.description ?? '').trim(),
    glyph: String(data.glyph ?? '·').trim() || '·',
    rarity,
    stack,
    slot,
    bonuses: Object.keys(bonuses).length ? bonuses : undefined,
    consumable: data.consumable === true ? true : undefined,
    material: data.material === true ? true : undefined,
    quest: data.quest === true ? true : undefined,
    key: data.key === true ? true : undefined,
    satchelW: satchelW > 1 ? satchelW : undefined,
    satchelH: satchelH > 1 ? satchelH : undefined,
    value: value > 0 ? value : undefined,
    healHp: healHp > 0 ? healHp : undefined,
    healSp: healSp > 0 ? healSp : undefined,
  }
}

/** Drops empty optional fields so each JSON file stays small and stable. */
export function serializeItem(item: ItemDef): ItemDef {
  const normalized = normalizeItem(item)
  const out: ItemDef = {
    id: normalized.id,
    name: normalized.name,
    description: normalized.description,
    glyph: normalized.glyph,
    rarity: normalized.rarity,
    stack: normalized.stack,
  }
  if (normalized.slot) out.slot = normalized.slot
  if (normalized.bonuses) out.bonuses = normalized.bonuses
  if (normalized.consumable) out.consumable = true
  if (normalized.material) out.material = true
  if (normalized.quest) out.quest = true
  if (normalized.key) out.key = true
  if (normalized.satchelW) out.satchelW = normalized.satchelW
  if (normalized.satchelH) out.satchelH = normalized.satchelH
  if (normalized.value) out.value = normalized.value
  if (normalized.healHp) out.healHp = normalized.healHp
  if (normalized.healSp) out.healSp = normalized.healSp
  return out
}
