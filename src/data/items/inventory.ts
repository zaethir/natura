import { chanceToFaces, rollD20, rollDice } from '../dice'
import { getItem } from './catalog'
import type { InventoryEntry, LootEntry } from './types'

/** Default pile cap. Upgrades will raise `character.bagCapacity` later. */
export const DEFAULT_BAG_CAPACITY = 12

export const SATCHEL_WIDTH = 220
export const SATCHEL_HEIGHT = 180
export const SATCHEL_TOKEN = 36

export function bagCapacity(value: number | undefined): number {
  const n = Math.floor(Number(value))
  if (!Number.isFinite(n) || n < 1) return DEFAULT_BAG_CAPACITY
  return n
}

export function emptyInventory(): InventoryEntry[] {
  return []
}

export function randomSatchelPose(): Pick<InventoryEntry, 'x' | 'y' | 'rotation'> {
  return {
    x: Math.floor(Math.random() * Math.max(1, SATCHEL_WIDTH - SATCHEL_TOKEN)),
    y: Math.floor(Math.random() * Math.max(1, SATCHEL_HEIGHT - SATCHEL_TOKEN)),
    rotation: Math.floor(Math.random() * 21) - 10,
  }
}

export interface AddToInventoryResult {
  inventory: InventoryEntry[]
  added: number
  leftover: number
}

export function addToInventory(
  inventory: InventoryEntry[],
  itemId: string,
  qty: number,
  capacity = DEFAULT_BAG_CAPACITY,
): AddToInventoryResult {
  const def = getItem(itemId)
  if (!def || qty <= 0) return { inventory, added: 0, leftover: 0 }

  const next = inventory.map((entry) => ({ ...entry }))
  let remaining = qty
  let added = 0

  if (def.stack > 1) {
    for (const entry of next) {
      if (entry.itemId !== itemId) continue
      const space = def.stack - entry.qty
      if (space <= 0) continue
      const add = Math.min(space, remaining)
      entry.qty += add
      remaining -= add
      added += add
      if (remaining === 0) return { inventory: next, added, leftover: 0 }
    }
  }

  while (remaining > 0) {
    if (next.length >= capacity) break
    const pile = Math.min(def.stack, remaining)
    next.push({
      uid: crypto.randomUUID(),
      itemId,
      qty: pile,
      ...randomSatchelPose(),
    })
    remaining -= pile
    added += pile
  }

  return { inventory: next, added, leftover: remaining }
}

export function removeQty(inventory: InventoryEntry[], uid: string, qty = 1): InventoryEntry[] {
  const next: InventoryEntry[] = []
  for (const entry of inventory) {
    if (entry.uid !== uid) {
      next.push({ ...entry })
      continue
    }
    const left = entry.qty - qty
    if (left > 0) next.push({ ...entry, qty: left })
  }
  return next
}

export function movePileToFront(inventory: InventoryEntry[], uid: string): InventoryEntry[] {
  const index = inventory.findIndex((entry) => entry.uid === uid)
  if (index < 0) return inventory
  const next = inventory.map((entry) => ({ ...entry }))
  const [pile] = next.splice(index, 1)
  next.push(pile)
  return next
}

export function updatePilePose(
  inventory: InventoryEntry[],
  uid: string,
  pose: Pick<InventoryEntry, 'x' | 'y'>,
): InventoryEntry[] {
  return inventory.map((entry) => (entry.uid === uid ? { ...entry, ...pose } : { ...entry }))
}

/**
 * Push overlapping piles apart until they no longer cover each other.
 * Rotation is left alone. Positions stay inside the satchel canvas.
 */
export function tidySatchel(
  inventory: InventoryEntry[],
  width: number,
  height: number,
): InventoryEntry[] {
  const next = inventory.map((entry) => ({ ...entry }))
  const min = SATCHEL_TOKEN - 2
  const maxX = Math.max(0, width - SATCHEL_TOKEN)
  const maxY = Math.max(0, height - SATCHEL_TOKEN)

  for (let pass = 0; pass < 48; pass++) {
    let moved = false
    for (let i = 0; i < next.length; i++) {
      for (let j = i + 1; j < next.length; j++) {
        const dx = next[j].x - next[i].x
        const dy = next[j].y - next[i].y
        const dist = Math.hypot(dx, dy) || 0.01
        if (dist >= min) continue
        const push = (min - dist) / 2
        const ux = dx / dist
        const uy = dy / dist
        next[i].x -= ux * push
        next[i].y -= uy * push
        next[j].x += ux * push
        next[j].y += uy * push
        moved = true
      }
    }
    for (const entry of next) {
      entry.x = Math.min(maxX, Math.max(0, Math.round(entry.x)))
      entry.y = Math.min(maxY, Math.max(0, Math.round(entry.y)))
    }
    if (!moved) break
  }

  return next
}

export function countItem(inventory: InventoryEntry[], itemId: string): number {
  return inventory.reduce((sum, entry) => (entry.itemId === itemId ? sum + entry.qty : sum), 0)
}

export function removeItemQty(inventory: InventoryEntry[], itemId: string, qty: number): InventoryEntry[] {
  let remaining = Math.max(0, Math.floor(qty))
  if (remaining <= 0) return inventory
  const next: InventoryEntry[] = []
  for (const entry of inventory) {
    if (remaining <= 0 || entry.itemId !== itemId) {
      next.push(entry)
      continue
    }
    if (entry.qty <= remaining) {
      remaining -= entry.qty
      continue
    }
    next.push({ ...entry, qty: entry.qty - remaining })
    remaining = 0
  }
  return next
}

/**
 * Independent d20 per row. A face inside faceMin–faceMax awards the row,
 * then qty is rolled as dice.
 */
export function rollLootTable(
  entries: LootEntry[],
  luck = 0,
): Array<{ itemId: string; qty: number }> {
  const drops: Array<{ itemId: string; qty: number }> = []
  const bonus = Math.floor(Math.max(0, luck) / 4)

  for (const entry of normalizeLootEntries(entries)) {
    if (!getItem(entry.itemId)) continue
    const face = Math.min(20, rollD20() + bonus)
    if (face < entry.faceMin || face > entry.faceMax) continue
    const qty = rollDice(entry.qty)
    if (qty > 0) drops.push({ itemId: entry.itemId, qty })
  }

  return drops
}

/**
 * Accepts the current shape and the short-lived percent/qtyMax shape from the
 * first crate, so a map saved overnight does not go silent.
 */
export function normalizeLootEntries(raw: unknown): LootEntry[] {
  if (!Array.isArray(raw)) return []
  const entries: LootEntry[] = []

  for (const row of raw) {
    if (!row || typeof row !== 'object') continue
    const record = row as Record<string, unknown>
    const itemId = typeof record.itemId === 'string' ? record.itemId : ''
    if (!itemId) continue

    let faceMin = Number(record.faceMin)
    let faceMax = Number(record.faceMax)
    if (!Number.isFinite(faceMin) || !Number.isFinite(faceMax)) {
      const chance = Number(record.chance)
      const faces = chanceToFaces(Number.isFinite(chance) ? chance : 100)
      faceMin = faces.faceMin
      faceMax = faces.faceMax
    }
    if (faceMin > faceMax) {
      const swap = faceMin
      faceMin = faceMax
      faceMax = swap
    }
    faceMin = clampFace(faceMin)
    faceMax = clampFace(faceMax)

    let qty = '1'
    if (typeof record.qty === 'string' && record.qty.trim()) {
      qty = record.qty.trim()
    } else if (typeof record.qty === 'number' && Number.isFinite(record.qty)) {
      const max = typeof record.qtyMax === 'number' ? record.qtyMax : record.qty
      qty = rangeToDice(record.qty, max)
    }

    entries.push({ itemId, faceMin, faceMax, qty })
  }

  return entries
}

function clampFace(value: number): number {
  return Math.min(20, Math.max(1, Math.round(value)))
}

function rangeToDice(min: number, max: number): string {
  const lo = Math.max(1, Math.floor(min))
  const hi = Math.max(lo, Math.floor(max))
  if (lo === hi) return String(lo)
  if (lo === 1) return `1d${hi}`
  return String(lo)
}

export function describeDrop(itemId: string, qty: number): string {
  const item = getItem(itemId)
  const name = item?.name ?? itemId
  if (qty === 1) return name
  return `${qty} ${name}`
}
