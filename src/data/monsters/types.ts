import type { LootEntry } from '../items/types'
import { normalizeLootEntries } from '../items/inventory'
import { rollD20 } from '../dice'

export type EnemyMoveId = 'strike' | 'spit' | 'idle'

export const ENEMY_MOVE_LABELS: Record<EnemyMoveId, string> = {
  strike: 'Strike',
  spit: 'Spit',
  idle: 'Idle',
}

/** How often this monster shows up on an area table. Mythic is 1 in 10,000. */
export const SPAWN_RARITIES = ['common', 'uncommon', 'rare', 'epic', 'fabled', 'mythic'] as const
export type SpawnRarity = (typeof SPAWN_RARITIES)[number]

export const SPAWN_RARITY_LABELS: Record<SpawnRarity, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  epic: 'Epic',
  fabled: 'Fabled',
  mythic: 'Mythic',
}

export const SPAWN_RARITY_HINT: Record<SpawnRarity, string> = {
  common: 'd20 1–12 (60%)',
  uncommon: 'd20 13–17 (25%)',
  rare: 'd20 18–19 (10%)',
  epic: '20, then 1–16 (4%)',
  fabled: '20, then 17–19, or a missed mythic chain (~1%)',
  mythic: '20, 20, 20, then 5+ (1 in 10,000)',
}

export function isSpawnRarity(value: string): value is SpawnRarity {
  return (SPAWN_RARITIES as readonly string[]).includes(value)
}

/**
 * Area-table cascade. A first 20 climbs into epic/fabled; three 20s and a
 * fourth die of 5+ is mythic — 16 / 160,000 = 1 / 10,000.
 */
export function rollSpawnRarity(): SpawnRarity {
  const first = rollD20()
  if (first <= 12) return 'common'
  if (first <= 17) return 'uncommon'
  if (first <= 19) return 'rare'
  const second = rollD20()
  if (second <= 16) return 'epic'
  if (second <= 19) return 'fabled'
  const third = rollD20()
  if (third <= 19) return 'fabled'
  return rollD20() >= 5 ? 'mythic' : 'fabled'
}

export function pickBySpawnRarity<T extends { rarity: SpawnRarity }>(
  entries: T[],
  rolled: SpawnRarity,
): T | null {
  if (entries.length === 0) return null
  const start = SPAWN_RARITIES.indexOf(rolled)
  for (let i = start; i >= 0; i--) {
    const pool = entries.filter((entry) => entry.rarity === SPAWN_RARITIES[i])
    if (pool.length) return pool[Math.floor(Math.random() * pool.length)]
  }
  for (let i = start + 1; i < SPAWN_RARITIES.length; i++) {
    const pool = entries.filter((entry) => entry.rarity === SPAWN_RARITIES[i])
    if (pool.length) return pool[Math.floor(Math.random() * pool.length)]
  }
  return entries[0] ?? null
}

export interface MonsterMove {
  id: EnemyMoveId
  weight: number
}

export interface MonsterDef {
  id: string
  name: string
  glyph: string
  rarity: SpawnRarity
  hp: number
  str: number
  agi: number
  toughness: number
  will: number
  speed: number
  /** DC for d20 + agility. */
  evade: number
  xp: number
  /** Copper dropped on a win. JSON may still use `gold` as the old key. */
  copper?: number
  damage: string
  spitDamage?: string
  moves: MonsterMove[]
  drops: LootEntry[]
}

export function serializeMonster(monster: MonsterDef): MonsterDef {
  return normalizeMonster(monster)
}

export function normalizeMonster(raw: unknown): MonsterDef {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Monster file is not an object.')
  }

  const data = raw as Record<string, unknown>
  const id = String(data.id ?? '').trim()
  if (!/^[a-z][a-z0-9_]*$/.test(id)) {
    throw new Error(`Invalid monster id "${id}".`)
  }

  const movesRaw = Array.isArray(data.moves) ? data.moves : []
  const moves: MonsterMove[] = movesRaw
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null
      const row = entry as Record<string, unknown>
      const moveId = String(row.id ?? '')
      if (moveId !== 'strike' && moveId !== 'spit' && moveId !== 'idle') return null
      const weight = Math.max(1, Math.floor(Number(row.weight) || 1))
      return { id: moveId, weight }
    })
    .filter((move): move is MonsterMove => move !== null)

  return {
    id,
    name: String(data.name ?? id).trim() || id,
    glyph: String(data.glyph ?? '·').trim() || '·',
    rarity: isSpawnRarity(String(data.rarity ?? '').trim()) ? (String(data.rarity).trim() as SpawnRarity) : 'common',
    hp: Math.max(1, Math.floor(Number(data.hp) || 1)),
    str: Math.max(0, Math.floor(Number(data.str) || 0)),
    agi: Math.max(0, Math.floor(Number(data.agi) || 0)),
    toughness: Math.max(0, Math.floor(Number(data.toughness) || 0)),
    will: Math.max(0, Math.floor(Number(data.will) || 0)),
    speed: Math.max(0, Math.floor(Number(data.speed) || 0)),
    evade: Math.max(1, Math.floor(Number(data.evade) || 10)),
    xp: Math.max(0, Math.floor(Number(data.xp) || 0)),
    copper: Math.max(0, Math.floor(Number(data.copper ?? data.gold) || 0)) || undefined,
    damage: String(data.damage ?? '1d4').trim() || '1d4',
    spitDamage: typeof data.spitDamage === 'string' && data.spitDamage.trim() ? data.spitDamage.trim() : undefined,
    moves: moves.length ? moves : [{ id: 'strike', weight: 1 }],
    drops: normalizeLootEntries(data.drops),
  }
}
