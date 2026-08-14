import { normalizeMonster, type MonsterDef } from './types'

const MONSTER_MODULES = import.meta.glob('./defs/*.json', { eager: true }) as Record<
  string,
  { default: unknown }
>

const FROM_DISK = new Map<string, MonsterDef>()

for (const [path, module] of Object.entries(MONSTER_MODULES)) {
  try {
    const monster = normalizeMonster(module.default)
    FROM_DISK.set(monster.id, monster)
  } catch (error) {
    console.warn(`Skipped monster file ${path}:`, error)
  }
}

/** Editor-created monsters that Vite has not hot-reloaded yet. */
const overlay = new Map<string, MonsterDef>()

function merged(): Map<string, MonsterDef> {
  const byId = new Map(FROM_DISK)
  for (const [id, monster] of overlay) byId.set(id, monster)
  return byId
}

export function getMonster(id: string): MonsterDef | undefined {
  return overlay.get(id) ?? FROM_DISK.get(id)
}

export function listMonsters(): MonsterDef[] {
  return [...merged().values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function rememberMonster(monster: MonsterDef): void {
  overlay.set(monster.id, monster)
}

export function forgetMonster(id: string): void {
  overlay.delete(id)
  FROM_DISK.delete(id)
}
