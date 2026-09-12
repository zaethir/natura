import type { MapObject, MapScreen } from '../world/types'
import { normalizeNpc, type NpcDef } from './types'

const NPC_MODULES = import.meta.glob('./defs/*.json', { eager: true }) as Record<
  string,
  { default: unknown }
>

const FROM_DISK = new Map<string, NpcDef>()

for (const [path, module] of Object.entries(NPC_MODULES)) {
  try {
    const npc = normalizeNpc(module.default)
    FROM_DISK.set(npc.id, npc)
  } catch (error) {
    console.warn(`Skipped NPC file ${path}:`, error)
  }
}

const overlay = new Map<string, NpcDef>()

function merged(): Map<string, NpcDef> {
  const byId = new Map(FROM_DISK)
  for (const [id, npc] of overlay) byId.set(id, npc)
  return byId
}

export function getNpc(id: string): NpcDef | undefined {
  return overlay.get(id) ?? FROM_DISK.get(id)
}

export function listNpcs(): NpcDef[] {
  return [...merged().values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function rememberNpc(npc: NpcDef): void {
  overlay.set(npc.id, npc)
}

export function forgetNpc(id: string): void {
  overlay.delete(id)
  FROM_DISK.delete(id)
}

export function npcIdOnObject(object: MapObject): string | undefined {
  const value = object.meta?.npcId
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export function npcIdAtTile(map: MapScreen, x: number, y: number): string | undefined {
  const fromObject = map.objects.find((object) => object.x === x && object.y === y && npcIdOnObject(object))
  if (fromObject) return npcIdOnObject(fromObject)
  const event = map.events.find((entry) => entry.type === 'npc' && entry.x === x && entry.y === y)
  return event && event.type === 'npc' ? event.npcId : undefined
}

/** Live view and editor both draw the catalog sprite so placements stay identical. */
export function resolveObjectSpriteId(map: MapScreen, object: MapObject): string {
  const npc = getNpc(npcIdOnObject(object) ?? npcIdAtTile(map, object.x, object.y) ?? '')
  return npc?.spriteId || object.assetId
}

export function findNpcByShop(shopId: string): NpcDef | undefined {
  return listNpcs().find((npc) => npc.shopId === shopId)
}
