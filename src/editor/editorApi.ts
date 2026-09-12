import { forgetEncounterTable, listEncounterTables, rememberEncounterTable } from '../data/encounters/catalog'
import {
  normalizeEncounterTable,
  serializeEncounterTable,
  type EncounterTable,
} from '../data/encounters/types'
import { forgetItem, listItems, rememberItem } from '../data/items/catalog'
import { normalizeItem, serializeItem } from '../data/items/schema'
import type { ItemDef } from '../data/items/types'
import { forgetMonster, listMonsters, rememberMonster } from '../data/monsters/catalog'
import { normalizeMonster, serializeMonster, type MonsterDef } from '../data/monsters/types'
import { forgetQuest, listQuests, rememberQuest } from '../data/quests/catalog'
import { normalizeQuest, serializeQuest, type QuestDef } from '../data/quests/types'
import { forgetNpc, listNpcs, rememberNpc } from '../data/npcs/catalog'
import { normalizeNpc, serializeNpc, type NpcDef } from '../data/npcs/types'
import { forgetShop, listShops, rememberShop } from '../data/shops/catalog'
import { normalizeShop, serializeShop, type ShopDef } from '../data/shops/types'
import { normalizeMap, type MapScreen, type WorldAsset, type WorldManifest } from '../data/world/types'
import { getAdminAuthHeaders, isDevEnvironment } from '../storage/admin'

import manifestFallback from '../data/world/manifest.json'
import mossClearingFallback from '../data/world/maps/moss_clearing.json'

export { buildAssetIndex } from '../data/world/assetIndex'

const EDITOR_BASE = '/__editor'

async function editorFetch<T>(path: string, init?: RequestInit): Promise<T> {
  if (!isDevEnvironment()) {
    throw new Error('The map editor only works while running the dev server.')
  }

  const headers: Record<string, string> = { ...getAdminAuthHeaders() }
  if (init?.body) headers['Content-Type'] = 'application/json'

  const response = await fetch(`${EDITOR_BASE}${path}`, { ...init, headers })

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null
    throw new Error(payload?.error ?? `Editor request failed (${response.status}).`)
  }

  return response.json() as Promise<T>
}

export async function editorHealthCheck(): Promise<boolean> {
  if (!isDevEnvironment()) return false
  try {
    const result = await fetch(`${EDITOR_BASE}/health`)
    return result.ok
  } catch {
    return false
  }
}

export async function loadManifest(): Promise<WorldManifest> {
  if (!isDevEnvironment()) return manifestFallback as WorldManifest
  try {
    return await editorFetch<WorldManifest>('/manifest')
  } catch {
    return manifestFallback as WorldManifest
  }
}

export async function saveManifest(manifest: WorldManifest): Promise<void> {
  await editorFetch('/manifest', {
    method: 'POST',
    body: JSON.stringify(manifest),
  })
}

export async function loadMap(mapId: string): Promise<MapScreen> {
  if (!isDevEnvironment()) {
    // JSON modules infer widened literal types, so the shape is re-asserted here.
    if (mapId === 'moss_clearing') return normalizeMap(mossClearingFallback as unknown as MapScreen)
    throw new Error(`Map "${mapId}" is unavailable outside dev mode.`)
  }

  return normalizeMap(await editorFetch<MapScreen>(`/map/${mapId}`))
}

export async function saveMap(map: MapScreen): Promise<void> {
  await editorFetch(`/map/${map.id}`, {
    method: 'POST',
    body: JSON.stringify(map),
  })
}

export async function deleteMap(mapId: string): Promise<void> {
  await editorFetch(`/map/${mapId}`, { method: 'DELETE' })
}

export async function listMaps(): Promise<string[]> {
  if (!isDevEnvironment()) return (manifestFallback as WorldManifest).maps
  try {
    const result = await editorFetch<{ maps: string[] }>('/maps')
    return result.maps
  } catch {
    return (manifestFallback as WorldManifest).maps
  }
}

export async function importAsset(options: {
  file: File
  name: string
  kind: WorldAsset['kind']
  width: number
  height: number
  solid: boolean
  existingIds: Set<string>
}): Promise<WorldAsset> {
  const arrayBuffer = await options.file.arrayBuffer()
  const bytes = new Uint8Array(arrayBuffer)

  let binary = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  const dataBase64 = btoa(binary)

  const safeName = options.file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
  const base = `file:${safeName.replace(/\.[^.]+$/, '')}`
  let assetId = base
  let suffix = 2
  while (options.existingIds.has(assetId)) {
    assetId = `${base}_${suffix++}`
  }

  const result = await editorFetch<{ asset: WorldAsset }>('/asset', {
    method: 'POST',
    body: JSON.stringify({
      filename: safeName,
      dataBase64,
      asset: {
        id: assetId,
        name: options.name,
        kind: options.kind,
        category: 'imported',
        width: options.width,
        height: options.height,
        solid: options.solid,
      },
    }),
  })

  return result.asset
}

export async function loadItems(): Promise<ItemDef[]> {
  if (!isDevEnvironment()) return listItems()
  try {
    const result = await editorFetch<{ items: unknown[] }>('/items')
    return result.items.flatMap((raw) => {
      try {
        return [normalizeItem(raw)]
      } catch {
        return []
      }
    }).sort((a, b) => a.name.localeCompare(b.name))
  } catch {
    return listItems()
  }
}

export async function saveItem(item: ItemDef): Promise<ItemDef> {
  const normalized = serializeItem(item)
  await editorFetch(`/item/${normalized.id}`, {
    method: 'POST',
    body: JSON.stringify(normalized),
  })
  rememberItem(normalized)
  return normalized
}

export async function deleteItem(itemId: string): Promise<void> {
  await editorFetch(`/item/${itemId}`, { method: 'DELETE' })
  forgetItem(itemId)
}

export async function loadMonsters(): Promise<MonsterDef[]> {
  if (!isDevEnvironment()) return listMonsters()
  try {
    const result = await editorFetch<{ monsters: unknown[] }>('/monsters')
    return result.monsters
      .flatMap((raw) => {
        try {
          return [normalizeMonster(raw)]
        } catch {
          return []
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  } catch {
    return listMonsters()
  }
}

export async function saveMonster(monster: MonsterDef): Promise<MonsterDef> {
  const normalized = serializeMonster(monster)
  await editorFetch(`/monster/${normalized.id}`, {
    method: 'POST',
    body: JSON.stringify(normalized),
  })
  rememberMonster(normalized)
  return normalized
}

export async function deleteMonster(monsterId: string): Promise<void> {
  await editorFetch(`/monster/${monsterId}`, { method: 'DELETE' })
  forgetMonster(monsterId)
}

export async function loadShops(): Promise<ShopDef[]> {
  if (!isDevEnvironment()) return listShops()
  try {
    const result = await editorFetch<{ shops: unknown[] }>('/shops')
    return result.shops
      .flatMap((raw) => {
        try {
          return [normalizeShop(raw)]
        } catch {
          return []
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  } catch {
    return listShops()
  }
}

export async function saveShop(shop: ShopDef): Promise<ShopDef> {
  const normalized = serializeShop(shop)
  await editorFetch(`/shop/${normalized.id}`, {
    method: 'POST',
    body: JSON.stringify(normalized),
  })
  rememberShop(normalized)
  return normalized
}

export async function deleteShop(shopId: string): Promise<void> {
  await editorFetch(`/shop/${shopId}`, { method: 'DELETE' })
  forgetShop(shopId)
}

export async function loadNpcs(): Promise<NpcDef[]> {
  if (!isDevEnvironment()) return listNpcs()
  try {
    const result = await editorFetch<{ npcs: unknown[] }>('/npcs')
    return result.npcs
      .flatMap((raw) => {
        try {
          return [normalizeNpc(raw)]
        } catch {
          return []
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  } catch {
    return listNpcs()
  }
}

export async function saveNpc(npc: NpcDef): Promise<NpcDef> {
  const normalized = serializeNpc(npc)
  await editorFetch(`/npc/${normalized.id}`, {
    method: 'POST',
    body: JSON.stringify(normalized),
  })
  rememberNpc(normalized)
  return normalized
}

export async function deleteNpc(npcId: string): Promise<void> {
  await editorFetch(`/npc/${npcId}`, { method: 'DELETE' })
  forgetNpc(npcId)
}

export async function loadQuests(): Promise<QuestDef[]> {
  if (!isDevEnvironment()) return listQuests()
  try {
    const result = await editorFetch<{ quests: unknown[] }>('/quests')
    return result.quests
      .flatMap((raw) => {
        try {
          return [normalizeQuest(raw)]
        } catch {
          return []
        }
      })
      .sort((a, b) => a.title.localeCompare(b.title))
  } catch {
    return listQuests()
  }
}

export async function saveQuest(quest: QuestDef): Promise<QuestDef> {
  const normalized = serializeQuest(quest)
  await editorFetch(`/quest/${normalized.id}`, {
    method: 'POST',
    body: JSON.stringify(normalized),
  })
  rememberQuest(normalized)
  return normalized
}

export async function deleteQuest(questId: string): Promise<void> {
  await editorFetch(`/quest/${questId}`, { method: 'DELETE' })
  forgetQuest(questId)
}

export async function loadEncounterTables(): Promise<EncounterTable[]> {
  if (!isDevEnvironment()) return listEncounterTables()
  try {
    const result = await editorFetch<{ encounters: unknown[] }>('/encounters')
    return result.encounters
      .flatMap((raw) => {
        try {
          return [normalizeEncounterTable(raw)]
        } catch {
          return []
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  } catch {
    return listEncounterTables()
  }
}

export async function saveEncounterTable(table: EncounterTable): Promise<EncounterTable> {
  const normalized = serializeEncounterTable(table)
  await editorFetch(`/encounter/${normalized.id}`, {
    method: 'POST',
    body: JSON.stringify(normalized),
  })
  rememberEncounterTable(normalized)
  return normalized
}

export async function deleteEncounterTable(tableId: string): Promise<void> {
  await editorFetch(`/encounter/${tableId}`, { method: 'DELETE' })
  forgetEncounterTable(tableId)
}

export function createObjectId(): string {
  return `obj-${crypto.randomUUID().slice(0, 8)}`
}
