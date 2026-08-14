import { rollD20 } from '../dice'
import type { MonsterDef } from './types'

export type VariantId =
  | 'normal'
  | 'runt'
  | 'elder'
  | 'prismatic'
  | 'metallic'
  | 'verdant'
  | 'gilded'
  | 'fractal'
  | 'astral'

export const VARIANT_LABELS: Record<VariantId, string> = {
  normal: 'Normal',
  runt: 'Runt',
  elder: 'Elder',
  prismatic: 'Prismatic',
  metallic: 'Metallic',
  verdant: 'Verdant',
  gilded: 'Gilded',
  fractal: 'Fractal',
  astral: 'Astral',
}

export interface VariantResult {
  id: VariantId
  name: string
  monster: MonsterDef
  xpMult: number
  goldMult: number
  dropRolls: number
  /** Force at least one drop from the table. */
  guaranteeDrop: boolean
  tint: string | null
}

/**
 * Luck adds floor(Luk/4) to the first d20, capped at 20. A 20 escalates into
 * the shiny table. Fractal splitting and Astral pets are stubbed as extra
 * loot/XP until those systems exist.
 */
export function rollVariant(luck: number): VariantId {
  const bonus = Math.floor(Math.max(0, luck) / 4)
  const first = Math.min(20, rollD20() + bonus)
  if (first <= 17) return 'normal'
  if (first === 18) return 'runt'
  if (first === 19) return 'elder'
  const second = rollD20()
  if (second <= 7) return 'prismatic'
  if (second <= 13) return 'metallic'
  if (second <= 17) return 'verdant'
  if (second === 18) return 'gilded'
  if (second === 19) return 'fractal'
  return 'astral'
}

export function applyVariant(monster: MonsterDef, id: VariantId): VariantResult {
  const scaled = scaleMonster(monster, id)
  const name = scaled.name
  const tint = id === 'normal' ? null : id

  switch (id) {
    case 'runt':
      return { id, name, monster: scaled, xpMult: 0.5, goldMult: 0.5, dropRolls: 1, guaranteeDrop: false, tint }
    case 'elder':
      return { id, name, monster: scaled, xpMult: 2, goldMult: 1, dropRolls: 1, guaranteeDrop: false, tint }
    case 'prismatic':
      return { id, name, monster: scaled, xpMult: 1, goldMult: 1, dropRolls: 4, guaranteeDrop: false, tint }
    case 'metallic':
      return { id, name, monster: scaled, xpMult: 1, goldMult: 5, dropRolls: 1, guaranteeDrop: false, tint }
    case 'verdant':
      return { id, name, monster: scaled, xpMult: 3.5, goldMult: 1, dropRolls: 1, guaranteeDrop: false, tint }
    case 'gilded':
      return { id, name, monster: scaled, xpMult: 1, goldMult: 3, dropRolls: 1, guaranteeDrop: true, tint }
    case 'fractal':
      return { id, name, monster: scaled, xpMult: 2, goldMult: 1, dropRolls: 2, guaranteeDrop: false, tint }
    case 'astral':
      return { id, name, monster: scaled, xpMult: 3, goldMult: 2, dropRolls: 1, guaranteeDrop: true, tint }
    default:
      return { id, name, monster: scaled, xpMult: 1, goldMult: 1, dropRolls: 1, guaranteeDrop: false, tint }
  }
}

function scaleMonster(monster: MonsterDef, id: VariantId): MonsterDef {
  const copy: MonsterDef = { ...monster, drops: monster.drops.map((row) => ({ ...row })) }
  copy.name = id === 'normal' ? monster.name : `${VARIANT_LABELS[id]} ${monster.name}`
  if (id === 'runt') {
    copy.hp = Math.max(1, Math.round(monster.hp * 0.6))
    copy.str = Math.max(0, Math.round(monster.str * 0.6))
    copy.agi = Math.max(0, Math.round(monster.agi * 0.6))
    copy.toughness = Math.max(0, Math.round(monster.toughness * 0.6))
    copy.speed = Math.max(0, Math.round(monster.speed * 0.6))
    copy.evade = Math.max(1, Math.round(monster.evade * 0.6))
  }
  if (id === 'elder' || id === 'fractal') {
    copy.hp = Math.max(1, Math.round(monster.hp * 1.5))
  }
  return copy
}
