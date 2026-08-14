import { getItem } from './catalog'
import type { ItemDef } from './types'

const USE_TEXT: Record<string, string> = {
  trail_ration: 'You chew the ration. Dry, but it settles the stomach.',
  field_bandage: 'You bind a scrape that was not there. The cloth is spent.',
  cap_mushroom: 'You eat the cap. Earthy. You are still not sure.',
  brook_chub: 'You eat it raw. The river is still in it.',
}

export function describeUse(item: ItemDef): string {
  return USE_TEXT[item.id] ?? `You use the ${item.name}.`
}

export function canConsume(itemId: string): boolean {
  return getItem(itemId)?.consumable === true
}
