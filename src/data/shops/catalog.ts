import { normalizeShop, type ShopDef } from './types'

const SHOP_MODULES = import.meta.glob('./defs/*.json', { eager: true }) as Record<
  string,
  { default: unknown }
>

const FROM_DISK = new Map<string, ShopDef>()

for (const [path, module] of Object.entries(SHOP_MODULES)) {
  try {
    const shop = normalizeShop(module.default)
    FROM_DISK.set(shop.id, shop)
  } catch (error) {
    console.warn(`Skipped shop file ${path}:`, error)
  }
}

const overlay = new Map<string, ShopDef>()

function merged(): Map<string, ShopDef> {
  const byId = new Map(FROM_DISK)
  for (const [id, shop] of overlay) byId.set(id, shop)
  return byId
}

export function getShop(id: string): ShopDef | undefined {
  return overlay.get(id) ?? FROM_DISK.get(id)
}

export function listShops(): ShopDef[] {
  return [...merged().values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function rememberShop(shop: ShopDef): void {
  overlay.set(shop.id, shop)
}

export function forgetShop(id: string): void {
  overlay.delete(id)
  FROM_DISK.delete(id)
}
