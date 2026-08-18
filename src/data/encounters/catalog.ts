import { getMonster } from '../monsters/catalog'
import { normalizeEncounterTable, rollEncounterRow, type EncounterTable } from './types'

const TABLE_MODULES = import.meta.glob('./defs/*.json', { eager: true }) as Record<
  string,
  { default: unknown }
>

const FROM_DISK = new Map<string, EncounterTable>()

for (const [path, module] of Object.entries(TABLE_MODULES)) {
  try {
    const table = normalizeEncounterTable(module.default)
    FROM_DISK.set(table.id, table)
  } catch (error) {
    console.warn(`Skipped encounter table ${path}:`, error)
  }
}

const overlay = new Map<string, EncounterTable>()

function merged(): Map<string, EncounterTable> {
  const byId = new Map(FROM_DISK)
  for (const [id, table] of overlay) byId.set(id, table)
  return byId
}

export function getEncounterTable(id: string | undefined): EncounterTable | undefined {
  if (!id) return undefined
  return overlay.get(id) ?? FROM_DISK.get(id)
}

export function listEncounterTables(): EncounterTable[] {
  return [...merged().values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function rememberEncounterTable(table: EncounterTable): void {
  overlay.set(table.id, table)
}

export function forgetEncounterTable(id: string): void {
  overlay.delete(id)
  FROM_DISK.delete(id)
}

export function rollEncounterTable(id: string | undefined): string | null {
  const table = getEncounterTable(id)
  if (!table) return null
  const rows = table.rows.filter((row) => getMonster(row.monsterId))
  return rollEncounterRow(rows, (monsterId) => getMonster(monsterId)?.rarity ?? 'common')
}
