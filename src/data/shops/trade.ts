import { getItem } from '../items/catalog'
import { addToInventory, bagCapacity, removeQty } from '../items/inventory'
import type { Character } from '../../storage/auth'
import { buyPrice, sellPrice, type ShopDef, type ShopStockRow } from './types'

export function remainingStock(character: Character, shop: ShopDef, row: ShopStockRow): number | null {
  if (!row.stock) return null
  const saved = character.shopStock?.[shop.id]?.[row.itemId]
  return typeof saved === 'number' ? saved : row.stock
}

export function listedRow(shop: ShopDef, itemId: string): ShopStockRow | undefined {
  return shop.inventory.find((row) => row.itemId === itemId)
}

export function canBuyRow(shop: ShopDef, row: ShopStockRow): boolean {
  return shop.allowBuy && row.canBuy !== false
}

export function canSellItem(shop: ShopDef, itemId: string): boolean {
  if (!shop.allowSell) return false
  const item = getItem(itemId)
  if (!item || item.quest || item.key) return false
  const row = listedRow(shop, itemId)
  if (row?.canSell) return true
  if (row && row.canBuy !== false) return true
  return !row
}

export function writeStock(character: Character, shopId: string, itemId: string, remaining: number): Character['shopStock'] {
  const next = { ...(character.shopStock ?? {}) }
  next[shopId] = { ...(next[shopId] ?? {}), [itemId]: remaining }
  return next
}

export function buyFromShop(
  character: Character,
  shop: ShopDef,
  itemId: string,
): { error: string } | { character: Character; name: string; price: number } {
  const row = listedRow(shop, itemId)
  if (!row || !canBuyRow(shop, row)) return { error: 'They do not sell that.' }
  const item = getItem(itemId)
  if (!item) return { error: 'That stock has gone missing.' }
  const stock = remainingStock(character, shop, row)
  if (stock === 0) return { error: 'Sold out.' }
  const price = buyPrice(shop, row)
  if ((character.gold ?? 0) < price) return { error: 'Not enough gold.' }
  const result = addToInventory(character.inventory ?? [], itemId, 1, bagCapacity(character.bagCapacity))
  if (!result.added) return { error: 'Your bag is full.' }
  return {
    name: item.name,
    price,
    character: {
      ...character,
      gold: (character.gold ?? 0) - price,
      inventory: result.inventory,
      shopStock: stock === null ? character.shopStock : writeStock(character, shop.id, itemId, stock - 1),
    },
  }
}

export function sellToShop(
  character: Character,
  shop: ShopDef,
  uid: string,
): { error: string } | { character: Character; name: string; price: number } {
  const entry = (character.inventory ?? []).find((pile) => pile.uid === uid)
  if (!entry) return { error: 'You are not carrying that.' }
  if (!canSellItem(shop, entry.itemId)) return { error: 'They will not buy that.' }
  const item = getItem(entry.itemId)
  if (!item) return { error: 'That is not worth selling.' }
  const price = sellPrice(shop, item, listedRow(shop, entry.itemId))
  return {
    name: item.name,
    price,
    character: {
      ...character,
      gold: (character.gold ?? 0) + price,
      inventory: removeQty(character.inventory ?? [], uid, 1),
    },
  }
}
