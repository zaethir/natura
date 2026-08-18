import { getItem } from '../items/catalog'
import type { ItemDef, Rarity } from '../items/types'

export const SHOP_ID_PATTERN = /^[a-z][a-z0-9_]*$/

/** Default listed prices in copper when an item has no `value`. 10c = 1s, 10s = 1g. */
export const RARITY_VALUE: Record<Rarity, number> = {
  common: 8,
  uncommon: 20,
  rare: 50,
  epic: 160,
  fabled: 400,
}

export interface ShopStockRow {
  itemId: string
  /** Absent or 0 means infinite stock. */
  stock?: number
  /** Overrides catalog value for this shop's buy price, in copper. */
  price?: number
  /** Merchant will sell this row to the player. Default true. */
  canBuy?: boolean
  /** Player can sell this item here even if it is not listed. Default follows shop.allowSell. */
  canSell?: boolean
}

export interface ShopDef {
  id: string
  name: string
  merchantName: string
  greeting: string
  farewell?: string
  closedText?: string
  /** Multiplier on catalog/override buy prices. 1 = listed price. */
  buyMultiplier: number
  /** Fraction of buy price paid when the player sells. 0.5 is standard. */
  sellMultiplier: number
  allowBuy: boolean
  allowSell: boolean
  /** If set, shop does nothing until this world flag is on. */
  requireFlag?: string
  /** Glyph shown in the stall portrait well. NPC portraits can share this later. */
  portrait?: string
  inventory: ShopStockRow[]
}

export function slugifyShopId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!slug) return 'shop'
  if (/^[0-9]/.test(slug)) return `shop_${slug}`
  return slug
}

export function catalogValue(item: ItemDef): number {
  if (item.value && item.value > 0) return item.value
  return RARITY_VALUE[item.rarity]
}

export function buyPrice(shop: ShopDef, row: ShopStockRow): number {
  const item = getItem(row.itemId)
  const base = row.price && row.price > 0 ? row.price : item ? catalogValue(item) : 1
  return Math.max(1, Math.round(base * shop.buyMultiplier))
}

export function sellPrice(shop: ShopDef, item: ItemDef, row?: ShopStockRow): number {
  const listedBuy = row ? buyPrice(shop, row) : Math.max(1, Math.round(catalogValue(item) * shop.buyMultiplier))
  return Math.max(1, Math.floor(listedBuy * shop.sellMultiplier))
}

function normalizeRow(raw: unknown): ShopStockRow | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  const itemId = String(data.itemId ?? '').trim()
  if (!itemId) return null
  const stock = Math.floor(Number(data.stock) || 0)
  const price = Math.floor(Number(data.price) || 0)
  return {
    itemId,
    stock: stock > 0 ? stock : undefined,
    price: price > 0 ? price : undefined,
    canBuy: data.canBuy === false ? false : undefined,
    canSell: data.canSell === true ? true : undefined,
  }
}

export function blankShop(): ShopDef {
  return {
    id: '',
    name: '',
    merchantName: '',
    greeting: 'Take a look.',
    buyMultiplier: 1,
    sellMultiplier: 0.5,
    allowBuy: true,
    allowSell: true,
    inventory: [],
  }
}

export function duplicateShop(source: ShopDef, id: string, name: string): ShopDef {
  return {
    ...structuredClone(source),
    id,
    name,
  }
}

export function normalizeShop(raw: unknown): ShopDef {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Shop file is not an object.')
  }
  const data = raw as Record<string, unknown>
  const id = String(data.id ?? '').trim()
  if (!SHOP_ID_PATTERN.test(id)) {
    throw new Error(`Invalid shop id "${id}".`)
  }
  const inventory = (Array.isArray(data.inventory) ? data.inventory : [])
    .map(normalizeRow)
    .filter((row): row is ShopStockRow => row !== null)

  return {
    id,
    name: String(data.name ?? id).trim() || id,
    merchantName: String(data.merchantName ?? '').trim() || 'Merchant',
    greeting: String(data.greeting ?? 'Take a look.').trim() || 'Take a look.',
    farewell: String(data.farewell ?? '').trim() || undefined,
    closedText: String(data.closedText ?? '').trim() || undefined,
    buyMultiplier: Math.max(0.1, Number(data.buyMultiplier) || 1),
    sellMultiplier: Math.max(0, Math.min(1, Number(data.sellMultiplier) || 0.5)),
    allowBuy: data.allowBuy !== false,
    allowSell: data.allowSell !== false,
    requireFlag: String(data.requireFlag ?? '').trim() || undefined,
    portrait: String(data.portrait ?? '').trim() || undefined,
    inventory,
  }
}

export function serializeShop(shop: ShopDef): ShopDef {
  const normalized = normalizeShop(shop)
  const out: ShopDef = {
    id: normalized.id,
    name: normalized.name,
    merchantName: normalized.merchantName,
    greeting: normalized.greeting,
    buyMultiplier: normalized.buyMultiplier,
    sellMultiplier: normalized.sellMultiplier,
    allowBuy: normalized.allowBuy,
    allowSell: normalized.allowSell,
    inventory: normalized.inventory.map((row) => {
      const next: ShopStockRow = { itemId: row.itemId }
      if (row.stock) next.stock = row.stock
      if (row.price) next.price = row.price
      if (row.canBuy === false) next.canBuy = false
      if (row.canSell) next.canSell = true
      return next
    }),
  }
  if (normalized.farewell) out.farewell = normalized.farewell
  if (normalized.closedText) out.closedText = normalized.closedText
  if (normalized.requireFlag) out.requireFlag = normalized.requireFlag
  if (normalized.portrait) out.portrait = normalized.portrait
  return out
}
