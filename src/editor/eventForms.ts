import type {
  ChoiceAction,
  EventChoice,
  EventTrigger,
  EventType,
  Facing,
  MapEvent,
} from '../data/world/types'
import type { LootEntry } from '../data/items/types'
import { isDiceExpr } from '../data/dice'
import { listEncounterTables } from '../data/encounters/catalog'
import { FOCUS_PRESETS } from '../data/encounters/types'
import { listMonsters } from '../data/monsters/catalog'
import { listNpcs } from '../data/npcs/catalog'
import { listQuests } from '../data/quests/catalog'
import { listShops } from '../data/shops/catalog'
import { questStageSelectOptions } from './questStageOptions'
import { openLootModal } from './lootModal'
import { openFormModal, type ModalField } from './modal'

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  warp: 'Warp — move to another map',
  arrival: 'Arrival point — a named landing spot',
  respawn: 'Set respawn — camps and inns',
  sign: 'Sign — a block of readable text',
  examine: 'Examine — one line of flavour',
  blocked_message: 'Blocked message — fires on bump',
  choice: 'Choice — text with buttons',
  loot: 'Loot — container or drop table',
  gather: 'Gather — harvest a node',
  encounter: 'Encounter — random zone from the area table',
  battle: 'Boss / scripted — a specific monster you can see',
  shop: 'Shop — open a merchant stall',
  npc: 'NPC — catalog person (portrait, time of day, quests)',
  quest: 'Quest — start or advance a quest',
}

/** Short tag drawn on the map canvas and used in the event list. */
export const EVENT_TYPE_TAGS: Record<EventType, string> = {
  warp: 'WARP',
  arrival: 'LAND',
  respawn: 'CAMP',
  sign: 'SIGN',
  examine: 'LOOK',
  blocked_message: 'BLOCK',
  choice: 'ASK',
  loot: 'LOOT',
  gather: 'NODE',
  encounter: 'ZONE',
  battle: 'BOSS',
  shop: 'SHOP',
  npc: 'NPC',
  quest: 'QUEST',
}

const TRIGGER_OPTIONS: { value: EventTrigger; label: string }[] = [
  { value: 'interact', label: 'Interact — player presses E' },
  { value: 'enter', label: 'Enter — player steps on the tile' },
  { value: 'bump', label: 'Bump — player walks into a blocked tile' },
]

const FACING_OPTIONS = [
  { value: '', label: 'Keep current facing' },
  { value: 'north', label: 'North' },
  { value: 'south', label: 'South' },
  { value: 'east', label: 'East' },
  { value: 'west', label: 'West' },
]

const CHOICE_HINT =
  'One per line: Label | action. Actions: close, respawn, rest, message: text, warp: mapId, x, y, battle: monsterId, flag, shop: shopId, quest: questId'

export { CHOICE_HINT }

function flagFields(existing: MapEvent | null): ModalField[] {
  return [
    {
      name: 'requireFlag',
      label: 'Require flag',
      value: existing?.requireFlag ?? '',
      hint: 'Optional. Event does nothing until this world flag is set.',
    },
    {
      name: 'hideWhenFlag',
      label: 'Hide when flag',
      value: existing?.hideWhenFlag ?? '',
      hint: 'Optional. Event disappears once this world flag is set.',
    },
    {
      name: 'requireQuestStage',
      label: 'Require quest stage',
      type: 'select',
      value: existing?.requireQuestStage ?? '',
      options: questStageSelectOptions(),
      hint: 'Event stays silent until this journal point.',
    },
    {
      name: 'hideWhenQuestStage',
      label: 'Hide when quest stage',
      type: 'select',
      value: existing?.hideWhenQuestStage ?? '',
      options: questStageSelectOptions(),
      hint: 'Event disappears once this journal point is reached.',
    },
  ]
}

function applyFlags<T extends MapEvent>(event: T, form: Record<string, string>): T {
  const requireFlag = form.requireFlag?.trim() || undefined
  const hideWhenFlag = form.hideWhenFlag?.trim() || undefined
  const requireQuestStage = form.requireQuestStage?.trim() || undefined
  const hideWhenQuestStage = form.hideWhenQuestStage?.trim() || undefined
  if (requireFlag) event.requireFlag = requireFlag
  if (hideWhenFlag) event.hideWhenFlag = hideWhenFlag
  if (requireQuestStage) event.requireQuestStage = requireQuestStage
  if (hideWhenQuestStage) event.hideWhenQuestStage = hideWhenQuestStage
  return event
}

function triggerField(value: EventTrigger): ModalField {
  return {
    name: 'trigger',
    label: 'Fires on',
    type: 'select',
    value,
    options: TRIGGER_OPTIONS,
  }
}

function labelField(value: string): ModalField {
  return {
    name: 'label',
    label: 'Label',
    value,
    hint: 'Shown in the event list, and as the E prompt in game.',
  }
}

export function serializeChoices(choices: EventChoice[]): string {
  return choices
    .map((choice) => {
      const action = choice.action
      switch (action.kind) {
        case 'close':
          return `${choice.label} | close`
        case 'respawn':
          return `${choice.label} | respawn${action.text ? `: ${action.text}` : ''}`
        case 'rest':
          return `${choice.label} | rest${action.text ? `: ${action.text}` : ''}`
        case 'message':
          return `${choice.label} | message: ${action.text}`
        case 'warp':
          return `${choice.label} | warp: ${action.mapId}, ${action.toX ?? 0}, ${action.toY ?? 0}`
        case 'battle':
          return `${choice.label} | battle: ${action.monsterId}${action.setFlag ? `, ${action.setFlag}` : ''}`
        case 'shop':
          return `${choice.label} | shop: ${action.shopId}`
        case 'quest':
          return `${choice.label} | quest: ${action.questId}`
      }
    })
    .join('\n')
}

function parseChoiceAction(raw: string): ChoiceAction {
  const [head, ...rest] = raw.split(':')
  const keyword = head.trim().toLowerCase()
  const argument = rest.join(':').trim()

  if (keyword === 'respawn') return argument ? { kind: 'respawn', text: argument } : { kind: 'respawn' }
  if (keyword === 'rest') return argument ? { kind: 'rest', text: argument } : { kind: 'rest' }
  if (keyword === 'message') return { kind: 'message', text: argument }
  if (keyword === 'warp') {
    const [mapId, x, y] = argument.split(',').map((part) => part.trim())
    return { kind: 'warp', mapId: mapId ?? '', toX: Number(x) || 0, toY: Number(y) || 0 }
  }
  if (keyword === 'battle') {
    const [monsterId, flag] = argument.split(',').map((part) => part.trim())
    return { kind: 'battle', monsterId: monsterId || 'slime', setFlag: flag || undefined }
  }
  if (keyword === 'shop') return { kind: 'shop', shopId: argument || 'moss_pack' }
  if (keyword === 'quest') return { kind: 'quest', questId: argument || 'clearing_errand' }
  return { kind: 'close' }
}

export function parseChoices(raw: string): EventChoice[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [label, ...actionParts] = line.split('|')
      return {
        label: label.trim(),
        action: parseChoiceAction(actionParts.join('|')),
      }
    })
    .filter((choice) => choice.label.length > 0)
}

function serializeLootLines(entries: LootEntry[]): string {
  return entries.map((row) => `${row.itemId} | ${row.faceMin}-${row.faceMax} | ${row.qty}`).join('\n')
}

function parseLootLines(raw: string | undefined): LootEntry[] {
  if (!raw?.trim()) return []
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [itemId, faces, qty] = line.split('|').map((part) => part.trim())
      const [minRaw, maxRaw] = (faces ?? '1-20').split('-').map((part) => part.trim())
      let faceMin = Math.max(1, Math.min(20, Math.floor(Number(minRaw) || 1)))
      let faceMax = Math.max(1, Math.min(20, Math.floor(Number(maxRaw) || 20)))
      if (faceMin > faceMax) {
        const swap = faceMin
        faceMin = faceMax
        faceMax = swap
      }
      const quantity = qty || '1'
      return {
        itemId: itemId || 'daisy',
        faceMin,
        faceMax,
        qty: isDiceExpr(quantity) ? quantity : '1',
      }
    })
}

function fieldsFor(type: EventType, existing: MapEvent | null, mapIds: string[]): ModalField[] {
  const trigger = existing?.trigger
  const label = existing?.label ?? ''
  const mapOptions = mapIds.map((id) => ({ value: id, label: id }))

  switch (type) {
    case 'warp': {
      const warp = existing?.type === 'warp' ? existing : null
      return [
        triggerField(trigger ?? 'enter'),
        labelField(label),
        {
          name: 'mapId',
          label: 'Target map',
          type: 'select',
          value: warp?.mapId ?? mapIds[0] ?? '',
          options: mapOptions,
        },
        {
          name: 'arrival',
          label: 'Arrival point name',
          value: warp?.arrival ?? '',
          hint: 'Optional. Wins over the coordinates below when it exists on the target map.',
        },
        { name: 'toX', label: 'Target X', type: 'number', value: String(warp?.toX ?? 0), min: 0 },
        { name: 'toY', label: 'Target Y', type: 'number', value: String(warp?.toY ?? 0), min: 0 },
        {
          name: 'facing',
          label: 'Facing on arrival',
          type: 'select',
          value: warp?.facing ?? '',
          options: FACING_OPTIONS,
        },
      ]
    }

    case 'arrival': {
      const arrival = existing?.type === 'arrival' ? existing : null
      return [
        labelField(label),
        {
          name: 'name',
          label: 'Arrival name',
          value: arrival?.name ?? '',
          hint: 'Warps on other maps target this, e.g. cave_mouth.',
        },
      ]
    }

    case 'respawn': {
      const respawn = existing?.type === 'respawn' ? existing : null
      return [
        triggerField(trigger ?? 'interact'),
        labelField(label),
        {
          name: 'text',
          label: 'Confirmation text',
          type: 'textarea',
          rows: 3,
          value: respawn?.text ?? '',
        },
      ]
    }

    case 'sign': {
      const sign = existing?.type === 'sign' ? existing : null
      return [
        triggerField(trigger ?? 'interact'),
        labelField(label),
        { name: 'title', label: 'Heading', value: sign?.title ?? '' },
        {
          name: 'text',
          label: 'Text',
          type: 'textarea',
          rows: 6,
          value: sign?.text ?? '',
          hint: 'Leave a blank line between paragraphs.',
        },
      ]
    }

    case 'examine':
    case 'blocked_message': {
      const message =
        existing?.type === 'examine' || existing?.type === 'blocked_message' ? existing : null
      return [
        triggerField(trigger ?? (type === 'blocked_message' ? 'bump' : 'interact')),
        labelField(label),
        { name: 'text', label: 'Text', type: 'textarea', rows: 4, value: message?.text ?? '' },
      ]
    }

    case 'choice': {
      const choice = existing?.type === 'choice' ? existing : null
      return [
        triggerField(trigger ?? 'interact'),
        labelField(label),
        { name: 'title', label: 'Heading', value: choice?.title ?? '' },
        { name: 'text', label: 'Text', type: 'textarea', rows: 4, value: choice?.text ?? '' },
        {
          name: 'choices',
          label: 'Choices',
          type: 'textarea',
          rows: 5,
          value: choice ? serializeChoices(choice.choices) : 'Leave | close',
          hint: CHOICE_HINT,
        },
      ]
    }

    case 'loot':
      return []

    case 'gather': {
      const gather = existing?.type === 'gather' ? existing : null
      return [
        triggerField(trigger ?? 'bump'),
        labelField(label || 'Harvest'),
        {
          name: 'skill',
          label: 'Skill',
          type: 'select',
          value: gather?.skill ?? 'forage',
          options: [
            { value: 'forage', label: 'Forage' },
            { value: 'woodcut', label: 'Woodcut' },
            { value: 'mine', label: 'Mine' },
            { value: 'fish', label: 'Fish' },
          ],
        },
        {
          name: 'difficulty',
          label: 'Difficulty',
          type: 'number',
          value: String(gather?.difficulty ?? 8),
          min: 1,
          max: 20,
          hint: 'Succeed when d20 + skill is at least this.',
        },
        {
          name: 'cooldownSec',
          label: 'Cooldown (seconds)',
          type: 'number',
          value: String(Math.round((gather?.cooldownMs ?? 30000) / 1000)),
          min: 1,
        },
        { name: 'failText', label: 'Fail text', value: gather?.failText ?? '' },
        { name: 'busyText', label: 'Busy text', value: gather?.busyText ?? '' },
        {
          name: 'successText',
          label: 'Success text',
          value: gather?.successText ?? '',
          hint: 'Optional. Use {item} for the name of what you actually picked up. Blank uses “You gather {item}.”',
        },
        {
          name: 'drops',
          label: 'Drops',
          type: 'textarea',
          rows: 4,
          value: serializeLootLines(gather?.entries ?? [{ itemId: 'daisy', faceMin: 1, faceMax: 20, qty: '1' }]),
          hint: 'One per line: item_id | faceMin-faceMax | qty. Example: brook_chub | 1-20 | 1',
        },
      ]
    }

    case 'encounter': {
      const previous = existing?.type === 'encounter' ? existing : null
      const tables = listEncounterTables()
      const focusChance = previous?.focus?.chance ?? 0
      const focusPreset = FOCUS_PRESETS.find((preset) => preset.chance === focusChance)?.id ?? (focusChance > 0 ? 'frequent' : 'none')
      return [
        triggerField(trigger ?? 'enter'),
        labelField(label || 'Wilds'),
        {
          name: 'tableId',
          label: 'Encounter table',
          type: 'select',
          value: previous?.tableId ?? '',
          options: [
            { value: '', label: 'Map default' },
            ...tables.map((table) => ({ value: table.id, label: table.name })),
          ],
          hint: 'Blank uses the map’s area table (woods, beach, cave…).',
        },
        {
          name: 'chance',
          label: 'Chance per step (%)',
          type: 'number',
          value: String(previous?.chance ?? 30),
          min: 1,
          max: 100,
        },
        {
          name: 'focusPreset',
          label: 'Special on this tile',
          type: 'select',
          value: previous?.focus ? focusPreset : 'none',
          options: FOCUS_PRESETS.map((preset) => ({ value: preset.id, label: preset.label })),
          hint: 'Rolled after the zone chance. Miss falls through to the area table. Bosses use Battle, not this.',
        },
        {
          name: 'focusMonsterId',
          label: 'Special monster',
          type: 'select',
          value: previous?.focus?.monsterId ?? previous?.monsterId ?? '',
          options: [
            { value: '', label: '—' },
            ...listMonsters().map((monster) => ({ value: monster.id, label: monster.name })),
          ],
        },
        {
          name: 'w',
          label: 'Zone width',
          type: 'number',
          value: String(previous?.w ?? 3),
          min: 1,
        },
        {
          name: 'h',
          label: 'Zone height',
          type: 'number',
          value: String(previous?.h ?? 2),
          min: 1,
        },
      ]
    }

    case 'battle': {
      const previous = existing?.type === 'battle' ? existing : null
      return [
        triggerField(trigger ?? 'interact'),
        labelField(label || 'Fight'),
        {
          name: 'monsterId',
          label: 'Monster',
          type: 'select',
          value: previous?.monsterId ?? 'skeleton',
          options: listMonsters().map((monster) => ({ value: monster.id, label: monster.name })),
        },
        {
          name: 'text',
          label: 'Lead-in text',
          type: 'textarea',
          rows: 3,
          value: previous?.text ?? '',
          hint: 'Optional. Shown before the fight. Leave blank to start immediately.',
        },
        {
          name: 'setFlag',
          label: 'Set flag on win',
          value: previous?.setFlag ?? '',
          hint: 'Optional. Set after a win, not on flee or death. Example: grave:opened',
        },
      ]
    }

    case 'shop': {
      const previous = existing?.type === 'shop' ? existing : null
      const shops = listShops()
      return [
        triggerField(trigger ?? 'interact'),
        labelField(label || 'Shop'),
        {
          name: 'shopId',
          label: 'Shop',
          type: 'select',
          value: previous?.shopId ?? shops[0]?.id ?? '',
          options: shops.map((shop) => ({ value: shop.id, label: `${shop.name} — ${shop.merchantName}` })),
        },
        {
          name: 'text',
          label: 'Lead-in text',
          type: 'textarea',
          rows: 3,
          value: previous?.text ?? '',
          hint: 'Optional. Shown before the stall opens.',
        },
      ]
    }

    case 'npc': {
      const previous = existing?.type === 'npc' ? existing : null
      const npcs = listNpcs()
      return [
        triggerField(trigger ?? 'interact'),
        labelField(label || (previous ? '' : 'Talk')),
        {
          name: 'npcId',
          label: 'Person',
          type: 'select',
          value: previous?.npcId ?? npcs[0]?.id ?? '',
          options: npcs.map((npc) => ({
            value: npc.id,
            label: npc.title ? `${npc.name} — ${npc.title}` : npc.name,
          })),
          hint: 'Portrait, sprite, and dialogue come from the NPC editor. Same person everywhere they are placed.',
        },
      ]
    }

    case 'quest': {
      const previous = existing?.type === 'quest' ? existing : null
      const quests = listQuests()
      return [
        triggerField(trigger ?? 'interact'),
        labelField(label || 'Quest'),
        {
          name: 'questId',
          label: 'Quest',
          type: 'select',
          value: previous?.questId ?? quests[0]?.id ?? '',
          options: quests.map((quest) => ({ value: quest.id, label: quest.title })),
        },
        {
          name: 'text',
          label: 'Lead-in text',
          type: 'textarea',
          rows: 3,
          value: previous?.text ?? '',
          hint: 'Talk lines before the journal updates. For people, prefer an NPC event and set the Talk target to the NPC id.',
        },
      ]
    }
  }
}

function build(
  type: EventType,
  id: string,
  x: number,
  y: number,
  form: Record<string, string>,
  _existing: MapEvent | null,
): MapEvent {
  const trigger = (form.trigger as EventTrigger) || 'interact'
  const label = form.label?.trim() || undefined

  switch (type) {
    case 'warp':
      return {
        id,
        type,
        x,
        y,
        trigger,
        label,
        mapId: form.mapId,
        arrival: form.arrival?.trim() || undefined,
        toX: Number(form.toX) || 0,
        toY: Number(form.toY) || 0,
        facing: (form.facing as Facing) || undefined,
      }
    case 'arrival':
      return { id, type, x, y, trigger: 'enter', label, name: form.name.trim() }
    case 'respawn':
      return { id, type, x, y, trigger, label, text: form.text?.trim() || undefined }
    case 'sign':
      return { id, type, x, y, trigger, label, title: form.title?.trim() || undefined, text: form.text }
    case 'examine':
      return { id, type, x, y, trigger, label, text: form.text }
    case 'blocked_message':
      return { id, type, x, y, trigger, label, text: form.text }
    case 'choice':
      return {
        id,
        type,
        x,
        y,
        trigger,
        label,
        title: form.title?.trim() || undefined,
        text: form.text,
        choices: parseChoices(form.choices),
      }
    case 'loot':
      return {
        id,
        type,
        x,
        y,
        trigger,
        label,
        entries: [],
      }
    case 'gather': {
      const parsed = parseLootLines(form.drops)
      return {
        id,
        type,
        x,
        y,
        trigger,
        label,
        skill: (form.skill as 'forage' | 'woodcut' | 'mine' | 'fish') || 'forage',
        difficulty: Math.max(1, Math.floor(Number(form.difficulty) || 8)),
        cooldownMs: Math.max(1000, Math.floor(Number(form.cooldownSec) || 30) * 1000),
        failText: form.failText?.trim() || undefined,
        busyText: form.busyText?.trim() || undefined,
        successText: form.successText?.trim() || undefined,
        entries: parsed.length ? parsed : [{ itemId: 'daisy', faceMin: 1, faceMax: 20, qty: '1' }],
      }
    }
    case 'encounter': {
      const focusPreset = FOCUS_PRESETS.find((preset) => preset.id === form.focusPreset)
      const focusMonster = form.focusMonsterId?.trim()
      const focus =
        focusPreset && focusPreset.chance > 0 && focusMonster
          ? { monsterId: focusMonster, chance: focusPreset.chance }
          : undefined
      return {
        id,
        type,
        x,
        y,
        trigger: 'enter',
        label,
        tableId: form.tableId?.trim() || undefined,
        chance: Math.max(1, Math.min(100, Math.floor(Number(form.chance) || 30))),
        w: Math.max(1, Math.floor(Number(form.w) || 1)),
        h: Math.max(1, Math.floor(Number(form.h) || 1)),
        focus,
      }
    }
    case 'battle':
      return {
        id,
        type,
        x,
        y,
        trigger,
        label,
        monsterId: form.monsterId || 'skeleton',
        text: form.text?.trim() || undefined,
        setFlag: form.setFlag?.trim() || undefined,
      }
    case 'shop':
      return {
        id,
        type,
        x,
        y,
        trigger,
        label,
        shopId: form.shopId || 'moss_pack',
        text: form.text?.trim() || undefined,
      }
    case 'npc': {
      const npcs = listNpcs()
      return {
        id,
        type,
        x,
        y,
        trigger,
        label: label || npcs.find((npc) => npc.id === form.npcId)?.name,
        npcId: form.npcId || npcs[0]?.id || '',
      }
    }
    case 'quest':
      return {
        id,
        type,
        x,
        y,
        trigger,
        label,
        questId: form.questId || 'clearing_errand',
        text: form.text?.trim() || undefined,
      }
  }
}

/** Opens the type picker for a fresh event, then its detail form. Null on cancel. */
export async function promptNewEvent(
  id: string,
  x: number,
  y: number,
  mapIds: string[],
): Promise<MapEvent | null> {
  const picked = await openFormModal({
    title: `New event at ${x}, ${y}`,
    submitLabel: 'Next',
    fields: [
      {
        name: 'type',
        label: 'Event type',
        type: 'select',
        value: 'sign',
        options: (Object.keys(EVENT_TYPE_LABELS) as EventType[]).map((type) => ({
          value: type,
          label: EVENT_TYPE_LABELS[type],
        })),
      },
    ],
  })
  if (!picked) return null

  return promptEditEvent({ id, type: picked.type as EventType, x, y }, mapIds)
}

/**
 * Opens the detail form for an event. Accepts a bare stub for new events so the
 * caller does not have to invent placeholder payload fields.
 */
export async function promptEditEvent(
  event: MapEvent | { id: string; type: EventType; x: number; y: number },
  mapIds: string[],
): Promise<MapEvent | null> {
  if (event.type === 'loot') return openLootModal({ ...event, type: 'loot' })

  const existing = 'trigger' in event ? (event as MapEvent) : null

  const result = await openFormModal({
    title: EVENT_TYPE_LABELS[event.type].split(' — ')[0],
    description: `Tile ${event.x}, ${event.y}`,
    submitLabel: 'Apply',
    fields: [...fieldsFor(event.type, existing, mapIds), ...flagFields(existing)],
  })
  if (!result) return null

  return applyFlags(build(event.type, event.id, event.x, event.y, result, existing), result)
}

export function describeEvent(event: MapEvent): string {
  switch (event.type) {
    case 'warp':
      return `→ ${event.mapId}${event.arrival ? ` @${event.arrival}` : ` ${event.toX ?? 0},${event.toY ?? 0}`}`
    case 'arrival':
      return event.name
    case 'respawn':
      return 'sets respawn'
    case 'choice':
      return `${event.choices.length} choices`
    case 'loot':
      return `${event.entries.length} drop${event.entries.length === 1 ? '' : 's'}`
    case 'gather':
      return `${event.skill} DC ${event.difficulty}`
    case 'encounter': {
      const table = event.tableId ? event.tableId : 'map table'
      const special = event.focus ? ` + ${event.focus.monsterId} ${event.focus.chance}%` : ''
      return `${table} ${event.chance}% ${event.w ?? 1}×${event.h ?? 1}${special}`
    }
    case 'battle':
      return `${event.monsterId}${event.setFlag ? ` → ${event.setFlag}` : ''}`
    case 'shop':
      return event.shopId
    case 'npc':
      return event.npcId
    case 'quest':
      return event.questId
    default:
      return event.text.split('\n')[0].slice(0, 40)
  }
}
