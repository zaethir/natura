import { getItem } from './catalog'
import type { ItemDef } from './types'

const USE_TEXT: Record<string, string> = {
  trail_ration: 'You chew the ration. Dry, but it settles the stomach.',
  field_bandage: 'You bind a scrape that was not there. The cloth is spent.',
  cap_mushroom: 'You eat the cap. Earthy. You are still not sure.',
  brook_chub: 'You eat it raw. The river is still in it.',
  frog: 'You eat it. The croak stops halfway.',
}

export function describeUse(item: ItemDef): string {
  return USE_TEXT[item.id] ?? `You use the ${item.name}.`
}

export function canConsume(itemId: string): boolean {
  return getItem(itemId)?.consumable === true
}

export function itemRestore(item: ItemDef | undefined): { hp: number; sp: number } | null {
  if (!item) return null
  const hp = Math.max(0, Math.floor(item.healHp ?? 0))
  const sp = Math.max(0, Math.floor(item.healSp ?? 0))
  if (hp <= 0 && sp <= 0) return null
  return { hp, sp }
}

export function restoreLine(hpGain: number, spGain: number): string {
  const parts: string[] = []
  if (hpGain > 0) parts.push(`${hpGain} HP`)
  if (spGain > 0) parts.push(`${spGain} SP`)
  if (parts.length === 0) return ''
  return `You recover ${parts.join(' and ')}.`
}
