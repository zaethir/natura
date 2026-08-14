import { normalizeItem } from './schema'
import type { ItemDef } from './types'

/**
 * Items are authored as one JSON file each under defs/. The game bundles them
 * at build time the same way maps are. The editor writes a single file per
 * save so a bad write cannot wipe the rest of the catalog.
 */
const ITEM_MODULES = import.meta.glob('./defs/*.json', { eager: true }) as Record<
  string,
  { default: unknown }
>

const FROM_DISK = new Map<string, ItemDef>()

for (const [path, module] of Object.entries(ITEM_MODULES)) {
  try {
    const item = normalizeItem(module.default)
    FROM_DISK.set(item.id, item)
  } catch (error) {
    console.warn(`Skipped item file ${path}:`, error)
  }
}

/** Editor-created items that Vite has not hot-reloaded yet. */
const overlay = new Map<string, ItemDef>()

function merged(): Map<string, ItemDef> {
  const byId = new Map(FROM_DISK)
  for (const [id, item] of overlay) byId.set(id, item)
  return byId
}

export function getItem(id: string): ItemDef | undefined {
  return overlay.get(id) ?? FROM_DISK.get(id)
}

export function listItems(): ItemDef[] {
  return [...merged().values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function rememberItem(item: ItemDef): void {
  overlay.set(item.id, item)
}

export function forgetItem(id: string): void {
  overlay.delete(id)
  FROM_DISK.delete(id)
}
