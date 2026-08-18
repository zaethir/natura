/** Smallest purse unit. All shop prices, drops, and quest coin are stored as copper. */
export const COPPER_PER_SILVER = 10
export const SILVER_PER_GOLD = 10
export const GOLD_PER_ARCLIGHT = 100
export const COPPER_PER_GOLD = COPPER_PER_SILVER * SILVER_PER_GOLD
export const COPPER_PER_ARCLIGHT = COPPER_PER_GOLD * GOLD_PER_ARCLIGHT

export const CURRENCY_NAME = 'Exilian Arc'
export const PREMIUM_NAME = 'Arclight crystal'

export interface ArcStack {
  gold: number
  silver: number
  copper: number
}

export function copperFromArc(stack: Partial<ArcStack>): number {
  const gold = Math.max(0, Math.floor(stack.gold ?? 0))
  const silver = Math.max(0, Math.floor(stack.silver ?? 0))
  const copper = Math.max(0, Math.floor(stack.copper ?? 0))
  return gold * COPPER_PER_GOLD + silver * COPPER_PER_SILVER + copper
}

export function splitArc(copper: number): ArcStack {
  const total = Math.max(0, Math.floor(copper))
  const gold = Math.floor(total / COPPER_PER_GOLD)
  const rest = total % COPPER_PER_GOLD
  const silver = Math.floor(rest / COPPER_PER_SILVER)
  return { gold, silver, copper: rest % COPPER_PER_SILVER }
}

/** "2g 4s 3c", omitting empty higher denominations. Empty purse is "0c". */
export function formatArc(copper: number): string {
  const total = Math.max(0, Math.floor(copper))
  if (total === 0) return '0c'
  const stack = splitArc(total)
  const parts: string[] = []
  if (stack.gold) parts.push(`${stack.gold}g`)
  if (stack.silver) parts.push(`${stack.silver}s`)
  if (stack.copper || parts.length === 0) parts.push(`${stack.copper}c`)
  return parts.join(' ')
}

export function formatArclight(count: number): string {
  const n = Math.max(0, Math.floor(count))
  return n === 1 ? '1 arclight' : `${n} arclight`
}

/** Reads the canonical purse. Old saves stored a single `gold` number; those values are copper. */
export function purseCopper(character: { copper?: number; gold?: number }): number {
  if (typeof character.copper === 'number' && Number.isFinite(character.copper)) {
    return Math.max(0, Math.floor(character.copper))
  }
  return Math.max(0, Math.floor(character.gold ?? 0))
}

export function withPurse<T extends { copper?: number; gold?: number }>(character: T, copper: number): T {
  return {
    ...character,
    copper: Math.max(0, Math.floor(copper)),
    gold: undefined,
  }
}

export function addCopper<T extends { copper?: number; gold?: number }>(character: T, amount: number): T {
  return withPurse(character, purseCopper(character) + Math.floor(amount))
}

export function spendCopper<T extends { copper?: number; gold?: number }>(
  character: T,
  amount: number,
): { ok: true; character: T } | { ok: false } {
  const cost = Math.max(0, Math.floor(amount))
  const have = purseCopper(character)
  if (have < cost) return { ok: false }
  return { ok: true, character: withPurse(character, have - cost) }
}

export function purseArclight(character: { arclight?: number }): number {
  return Math.max(0, Math.floor(character.arclight ?? 0))
}

/**
 * Premium conversion is one-way and never automatic. 100 gold (10,000c) = 1 crystal.
 * Call this only from an explicit bank or cash-shop action.
 */
export function copperForArclight(crystals: number): number {
  return Math.max(0, Math.floor(crystals)) * COPPER_PER_ARCLIGHT
}
