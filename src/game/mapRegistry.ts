import manifest from '../data/world/manifest.json'
import { normalizeMap, type MapScreen } from '../data/world/types'

/**
 * Maps are authored as JSON on disk by the editor and bundled at build time, so
 * the game reads them without needing the dev-only editor API. A new file in
 * maps/ is picked up automatically.
 */
const MAP_MODULES = import.meta.glob('../data/world/maps/*.json', { eager: true }) as Record<
  string,
  { default: MapScreen }
>

const MAPS = new Map<string, MapScreen>()

for (const [path, module] of Object.entries(MAP_MODULES)) {
  const id = path.split('/').pop()?.replace(/\.json$/, '')
  if (!id) continue
  MAPS.set(id, normalizeMap(module.default))
}

export function getGameMap(mapId: string): MapScreen | null {
  return MAPS.get(mapId) ?? null
}

export function listGameMapIds(): string[] {
  return [...MAPS.keys()].sort()
}

export function getDefaultMapId(): string {
  const preferred = manifest.defaultMapId
  if (preferred && MAPS.has(preferred)) return preferred
  return listGameMapIds()[0] ?? preferred
}
