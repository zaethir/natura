import type { LootEntry } from '../items/types'
import { normalizeLootEntries } from '../items/inventory'

export type EnemyMoveId = 'strike' | 'spit' | 'idle'

export const ENEMY_MOVE_LABELS: Record<EnemyMoveId, string> = {
  strike: 'Strike',
  spit: 'Spit',
  idle: 'Idle',
}

export interface MonsterMove {
  id: EnemyMoveId
  weight: number
}

export interface MonsterDef {
  id: string
  name: string
  glyph: string
  hp: number
  str: number
  agi: number
  toughness: number
  will: number
  speed: number
  /** DC for d20 + agility. */
  evade: number
  xp: number
  gold?: number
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
    hp: Math.max(1, Math.floor(Number(data.hp) || 1)),
    str: Math.max(0, Math.floor(Number(data.str) || 0)),
    agi: Math.max(0, Math.floor(Number(data.agi) || 0)),
    toughness: Math.max(0, Math.floor(Number(data.toughness) || 0)),
    will: Math.max(0, Math.floor(Number(data.will) || 0)),
    speed: Math.max(0, Math.floor(Number(data.speed) || 0)),
    evade: Math.max(1, Math.floor(Number(data.evade) || 10)),
    xp: Math.max(0, Math.floor(Number(data.xp) || 0)),
    gold: Math.max(0, Math.floor(Number(data.gold) || 0)) || undefined,
    damage: String(data.damage ?? '1d4').trim() || '1d4',
    spitDamage: typeof data.spitDamage === 'string' && data.spitDamage.trim() ? data.spitDamage.trim() : undefined,
    moves: moves.length ? moves : [{ id: 'strike', weight: 1 }],
    drops: normalizeLootEntries(data.drops),
  }
}
