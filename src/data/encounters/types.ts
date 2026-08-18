import {
  isSpawnRarity,
  pickBySpawnRarity,
  rollSpawnRarity,
  type SpawnRarity,
} from '../monsters/types'

export const ENCOUNTER_ID_PATTERN = /^[a-z][a-z0-9_]*$/

export const FOCUS_PRESETS = [
  { id: 'none', chance: 0, label: 'None — area table only' },
  { id: 'infrequent', chance: 10, label: 'Infrequent (10%)' },
  { id: 'frequent', chance: 50, label: 'Frequent (50%)' },
  { id: 'always', chance: 100, label: 'Always this monster' },
] as const

export interface EncounterRow {
  monsterId: string
  /** Override the monster's own rarity for this area only. */
  rarity?: SpawnRarity
}

export interface EncounterTable {
  id: string
  name: string
  /** Shown in the editor. */
  summary?: string
  rows: EncounterRow[]
}

export interface EncounterFocus {
  monsterId: string
  /** 0–100. Rolled after the zone's encounter chance succeeds. Miss falls through to the table. */
  chance: number
}

function rowFromRaw(raw: unknown): EncounterRow[] {
  if (!raw || typeof raw !== 'object') return []
  const data = raw as Record<string, unknown>
  const monsterId = String(data.monsterId ?? '').trim()
  if (!monsterId) return []
  const rarityRaw = String(data.rarity ?? '').trim()
  const rarity = isSpawnRarity(rarityRaw) ? rarityRaw : undefined
  const rows: EncounterRow[] = [{ monsterId, rarity }]
  const escalate = data.escalate
  if (escalate && typeof escalate === 'object') {
    const extra = String((escalate as Record<string, unknown>).monsterId ?? '').trim()
    if (extra && extra !== monsterId) rows.push({ monsterId: extra })
  }
  return rows
}

export function slugifyEncounterId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!slug) return 'encounters'
  if (/^[0-9]/.test(slug)) return `encounters_${slug}`
  return slug
}

export function blankEncounterTable(): EncounterTable {
  return {
    id: '',
    name: '',
    summary: '',
    rows: [{ monsterId: 'slime' }],
  }
}

export function duplicateEncounterTable(source: EncounterTable, id: string, name: string): EncounterTable {
  return {
    ...structuredClone(source),
    id,
    name,
  }
}

export function normalizeEncounterTable(raw: unknown): EncounterTable {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Encounter table is not an object.')
  }
  const data = raw as Record<string, unknown>
  const id = String(data.id ?? '').trim()
  if (!ENCOUNTER_ID_PATTERN.test(id)) {
    throw new Error(`Invalid encounter table id "${id}".`)
  }
  const seen = new Set<string>()
  const rows: EncounterRow[] = []
  for (const entry of Array.isArray(data.rows) ? data.rows : []) {
    for (const row of rowFromRaw(entry)) {
      if (seen.has(row.monsterId)) continue
      seen.add(row.monsterId)
      rows.push(row)
    }
  }
  if (rows.length === 0) {
    throw new Error(`Encounter table "${id}" needs at least one monster.`)
  }
  return {
    id,
    name: String(data.name ?? id).trim() || id,
    summary: String(data.summary ?? '').trim() || undefined,
    rows,
  }
}

export function serializeEncounterTable(table: EncounterTable): EncounterTable {
  const normalized = normalizeEncounterTable(table)
  return {
    id: normalized.id,
    name: normalized.name,
    summary: normalized.summary,
    rows: normalized.rows.map((row) => {
      const out: EncounterRow = { monsterId: row.monsterId }
      if (row.rarity) out.rarity = row.rarity
      return out
    }),
  }
}

export function rollEncounterRow(
  rows: EncounterRow[],
  rarityOf: (monsterId: string) => SpawnRarity,
): string | null {
  const entries = rows
    .filter((row) => row.monsterId)
    .map((row) => ({
      monsterId: row.monsterId,
      rarity: row.rarity ?? rarityOf(row.monsterId),
    }))
  if (entries.length === 0) return null
  return pickBySpawnRarity(entries, rollSpawnRarity())?.monsterId ?? null
}

export function focusPresetId(chance: number): string {
  const match = FOCUS_PRESETS.find((preset) => preset.chance === chance)
  return match?.id ?? 'none'
}
